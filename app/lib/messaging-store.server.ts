import {marketingConsentVersion, normalizeCollectivePhone, smsSendingCountries, supportsCollectiveSms} from './collective-phone';
import {listFieldPage, readField, readFieldValues, recordKey, writeFields, type Field} from './collective-shopify.server';
import {sendTwilioMessage, twilioConfiguration} from './twilio.server';

export type Channel = 'sms' | 'rcs';
export type Audience = 'all' | 'active' | 'invited' | 'pending';
type Purpose = 'decision' | 'campaign' | 'reply' | 'enrollment';
type Status = 'not-configured' | 'suppressed' | 'submitting' | 'unknown' | 'rejected' | 'accepted' | 'queued' | 'sending' | 'sent' | 'delivered' | 'read' | 'failed' | 'undelivered' | 'canceled';

export interface Delivery {
  id: string;
  phone: string;
  channel: Channel;
  actualChannel: Channel | null;
  purpose: Purpose;
  status: Status;
  sid: string | null;
  errorCode: string | null;
  createdAt: string;
  updatedAt: string;
  staffId: string | null;
  // Only freeform staff replies are copied here. Invitation bodies contain a secret.
  replyBody?: string;
  inReplyTo?: string;
}

export interface InboxMessage {
  sid: string;
  phone: string;
  body: string;
  optOut: 'STOP' | 'START' | 'HELP' | null;
  channel: Channel;
  createdAt: string;
}

type CampaignInput = {id: string; title: string; body: string; audience: Audience; channel: Channel; staffId: string};
export interface Campaign {
  id: string;
  title: string;
  body: string;
  audience: Audience;
  channel: Channel;
  state: 'draft' | 'sending' | 'complete';
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
  startedAt: string | null;
  phase: 'audience' | 'dispatch';
  rosterCursor: string | null;
  snapshotPages: number;
  sendPage: number;
  sendOffset: number;
  recipients: number;
  processed: number;
}

export class MessagingError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

type Recipient = {
  id: string; phone: string; status: string; created_at: string;
  sms_consented_at?: string | null; sms_consent_version?: string | null; notice_id?: string | null;
  marketing_consented_at?: string | null; marketing_consent_version?: string | null;
};
type Preference = {blocked: boolean; lastStop: string | null};
const initialPreference: Preference = {blocked: false, lastStop: null};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hex = /^[0-9a-f]{64}$/;
const sidPattern = /^(SM|MM)[0-9a-f]{32}$/i;
const statuses = new Set(['active', 'invited', 'pending']);
const audiences = new Set<Audience>(['all', 'active', 'invited', 'pending']);
const busy = () => new MessagingError('This record changed. Refresh to see its current state.', 409);
const iso = () => new Date().toISOString();
const ledger = (campaignId?: string) => campaignId ? 'msg_campaign_' + campaignId.replaceAll('-', '') : 'msg_direct';
const snapshotNamespace = (id: string) => 'msg_audience_' + id.replaceAll('-', '');
const pageKey = (n: number) => 'page_' + n;

async function valuesPage<T>(env: Env, kind: string, after: string | null) {
  const page = await listFieldPage<T>(env, kind, after);
  return {rows: page.rows.map(item => item.value), next: page.hasNextPage ? page.endCursor : null};
}

export const listCampaigns = (env: Env, after: string | null = null) => valuesPage<Campaign>(env, 'msg_campaigns', after);
export const listDirectDeliveries = (env: Env, after: string | null = null) => valuesPage<Delivery>(env, ledger(), after);
export async function listInbox(env: Env, after: string | null = null) {
  const page = await valuesPage<InboxMessage>(env, 'msg_inbox', after);
  const conversations = await readFieldValues<string[]>(env, 'msg_replies', page.rows.map(row => row.sid));
  const keys = conversations.flatMap(ids => ids ?? []);
  const receipts = new Map<string, Delivery>();
  for (let i = 0; i < keys.length; i += 50) {
    const batch = await readFieldValues<Delivery>(env, ledger(), keys.slice(i, i + 50));
    for (const receipt of batch) if (receipt) receipts.set(receipt.id, receipt);
  }
  return {...page, rows: page.rows.map((row, i) => {
    const replies = (conversations[i] ?? []).flatMap(id => {
      const delivery = receipts.get(id);
      return delivery?.replyBody ? [{body: delivery.replyBody, status: delivery.status, updatedAt: delivery.updatedAt}] : [];
    });
    return {...row, replies, reply: replies.at(-1) ?? null};
  })};
}
export async function listCampaignDeliveries(env: Env, id: string, after: string | null = null) {
  if (!uuid.test(id)) throw new MessagingError('Unknown campaign.', 404);
  return valuesPage<Delivery>(env, ledger(id), after);
}
export async function getCampaign(env: Env, id: string) {
  if (!uuid.test(id)) return null;
  return (await readField<Campaign>(env, 'msg_campaigns', id)).value;
}

function draftValues(input: CampaignInput) {
  const {id, audience, channel} = input;
  const title = input.title.trim();
  const body = input.body.trim();
  if (!uuid.test(id) || !input.staffId || !audiences.has(audience) || !['sms','rcs'].includes(channel)) throw new MessagingError('Choose an audience and a channel.');
  if (!title || title.length > 100) throw new MessagingError('Enter a title of 1–100 characters.');
  if (!body || body.length > 1600) throw new MessagingError('Enter a message of 1–1600 characters.');
  if (!/^FORMAL:\s*\S/i.test(body) || !/\bReply STOP to opt out\.?$/i.test(body)) throw new MessagingError('Include the FORMAL sender name and the STOP instruction.');
  return {id, audience, channel, title, body};
}

export async function createCampaign(env: Env, input: CampaignInput): Promise<Campaign> {
  const values = draftValues(input);
  const field = await readField<Campaign>(env, 'msg_campaigns', input.id);
  if (field.value) {
    if (field.value.createdBy === input.staffId && Object.entries(values).every(([key, value]) => field.value![key as keyof Campaign] === value)) return field.value;
    throw busy();
  }
  const now = iso();
  const campaign: Campaign = {...values, state: 'draft', createdBy: input.staffId, createdAt: now, updatedAt: now, revision: 1,
    startedAt: null, phase: 'audience', rosterCursor: null, snapshotPages: 0, sendPage: 0, sendOffset: 0, recipients: 0, processed: 0};
  if (!await writeFields(env, [{...field, value: campaign}])) throw busy();
  return campaign;
}

export async function updateCampaign(env: Env, input: CampaignInput & {revision: number}): Promise<Campaign> {
  const values = draftValues(input);
  const field = await readField<Campaign>(env, 'msg_campaigns', input.id);
  if (field.value?.state !== 'draft' || field.value.revision !== input.revision) throw busy();
  const campaign = {...field.value, ...values, revision: input.revision + 1, updatedAt: iso()};
  if (!await writeFields(env, [{...field, value: campaign}])) throw busy();
  return campaign;
}

function eligible(env: Env, row: Recipient, pref: Preference | null, audience: Audience, cutoff: string) {
  return !pref?.blocked && !!row.marketing_consent_version && !!row.marketing_consented_at
    && row.marketing_consented_at <= cutoff && row.created_at <= cutoff
    && (!pref?.lastStop || row.marketing_consented_at > pref.lastStop)
    && statuses.has(row.status) && (audience === 'all' || row.status === audience)
    && supportsCollectiveSms(row.phone, smsSendingCountries(env));
}

async function audiencePage(env: Env, audience: Audience, after: string | null, cutoff: string) {
  const page = await listFieldPage<Recipient>(env, 'sms_members', after, 50);
  const candidates = page.rows.map(({value}) => value).filter(row => eligible(env, row, null, audience, cutoff));
  const prefs = await readFieldValues<Preference>(env, 'msg_consent', candidates.map(row => row.id));
  const ids = candidates.filter((row, i) => eligible(env, row, prefs[i], audience, cutoff)).map(row => row.id);
  return {ids, next: page.hasNextPage ? page.endCursor : null};
}

export async function previewAudience(env: Env, audience: Audience, after: string | null = null) {
  if (!audiences.has(audience)) throw new MessagingError('Unknown audience.');
  let count = 0;
  let next = after;
  const cutoff = iso();
  for (let i = 0; i < 3; i++) {
    const page = await audiencePage(env, audience, next, cutoff);
    count += page.ids.length;
    next = page.next;
    if (!next) break;
  }
  return {count, next};
}

function ensureChannel(env: Env, channel: Channel) {
  if (!twilioConfiguration(env)[channel]) {
    throw new MessagingError(channel === 'rcs' ? 'Connect an approved RCS sender and its SMS fallback first.' : 'Connect a Twilio SMS sender first.', 503);
  }
}

async function saveCampaign(env: Env, field: Field<Campaign>, patch: Partial<Campaign>, extra: Field<unknown>[] = []) {
  if (!field.value) throw new MessagingError('Campaign not found.', 404);
  const next = {...field.value, ...patch, revision: field.value.revision + 1, updatedAt: iso()};
  if (!await writeFields(env, [{...field, value: next}, ...extra])) throw busy();
  return next;
}

// Freeze recipient IDs in durable pages before sending anything. Keep each
// Oxygen request small. A second operator can safely resume at the saved cursor.
export async function sendCampaignBatch(env: Env, id: string, revision: number) {
  if (!uuid.test(id)) throw new MessagingError('Unknown campaign.', 404);
  const field = await readField<Campaign>(env, 'msg_campaigns', id);
  const campaign = field.value;
  if (!campaign) throw new MessagingError('Campaign not found.', 404);
  if (campaign.state === 'complete') return {complete: true, processed: 0};
  if (campaign.revision !== revision) throw busy();
  ensureChannel(env, campaign.channel);
  const cutoff = campaign.startedAt ?? iso();
  if (campaign.phase === 'audience') {
    const {ids, next} = await audiencePage(env, campaign.audience, campaign.rosterCursor, cutoff);
    const writes: Field<unknown>[] = [];
    if (ids.length) {
      const snapshot = await readField<string[]>(env, snapshotNamespace(id), pageKey(campaign.snapshotPages));
      if (snapshot.value) throw busy();
      writes.push({...snapshot, value: ids});
    }
    const pages = campaign.snapshotPages + writes.length;
    const complete = !next && pages === 0;
    await saveCampaign(env, field, {startedAt: cutoff, state: complete ? 'complete' : 'sending', phase: next ? 'audience' : 'dispatch',
      snapshotPages: pages, recipients: campaign.recipients + ids.length, rosterCursor: next}, writes);
    return {complete, processed: 0};
  }

  const page = await readField<string[]>(env, snapshotNamespace(id), pageKey(campaign.sendPage));
  if (!page.value) throw new MessagingError('The recipient list could not be loaded.', 503);
  const ids = page.value.slice(campaign.sendOffset, campaign.sendOffset + 3);
  for (const recipientId of ids) {
    const member = (await readField<Recipient>(env, 'sms_members', recipientId)).value;
    if (!member) continue;
    const delivery = await dispatchMessage(env, {key: id, phone: member.phone, body: campaign.body, channel: campaign.channel,
      purpose: 'campaign', campaign, staffId: campaign.createdBy});
    if (delivery.status === 'submitting') throw new MessagingError('Another request is submitting this batch. Refresh to see its status.', 409);
    if (delivery.status === 'not-configured') throw new MessagingError('Twilio is unavailable. Reconnect it to continue.', 503);
  }
  const offset = campaign.sendOffset + ids.length;
  const finishedPage = offset >= page.value.length;
  const sendPage = campaign.sendPage + (finishedPage ? 1 : 0);
  const complete = sendPage >= campaign.snapshotPages;
  await saveCampaign(env, field, {state: complete ? 'complete' : 'sending', sendPage, sendOffset: finishedPage ? 0 : offset, processed: campaign.processed + ids.length});
  return {complete, processed: ids.length};
}

function deliveryKey(purpose: Purpose, key: string, phone: string) {
  return recordKey([purpose, key, phone].join('/'));
}

type Message = {
  key: string; phone: string; body: string; channel: Channel; purpose: Purpose;
  campaign?: Campaign; staffId?: string; incomingAt?: string; inReplyTo?: string;
};

// Claim is a permanent once-only marker. After transport uncertainty a retry
// can inspect this delivery, but can't issue another POST for the same message.
export async function dispatchMessage(env: Env, input: Message): Promise<Delivery> {
  const phone = normalizeCollectivePhone(input.phone);
  if (!phone || !input.key || !input.body.trim() || input.body.length > 1600) throw new MessagingError('Invalid message or phone number.');
  const id = await deliveryKey(input.purpose, input.key, phone);
  const kind = ledger(input.campaign?.id);
  const memberId = await recordKey(phone);
  const now = iso();
  const initial: Delivery = {id, phone, channel: input.channel, actualChannel: null, purpose: input.purpose, status: 'submitting', sid: null, errorCode: null,
    createdAt: now, updatedAt: now, staffId: input.staffId || null, ...(input.purpose === 'reply' ? {replyBody: input.body, inReplyTo: input.inReplyTo} : {})};
  for (let attempt = 0; attempt < 4; attempt++) {
    const [existing, pref, member] = await Promise.all([
      readField<Delivery>(env, kind, id), readField<Preference>(env, 'msg_consent', memberId),
      input.purpose !== 'reply' ? readField<Recipient>(env, 'sms_members', memberId) : null,
    ]);
    if (existing.value?.replyBody && existing.value.replyBody !== input.body) throw new MessagingError('This reply has already been submitted with different text.', 409);
    if (existing.value && existing.value.status !== 'not-configured') {
      // A worker can stop after claiming a message and before its REST result.
      // Surface an old in-flight record as uncertain without retrying its POST.
      if (existing.value.status === 'submitting' && Date.parse(existing.value.updatedAt) < Date.now() - 120_000) {
        return settle(env, kind, id, null, 'unknown', null, null);
      }
      return existing.value;
    }
    let allowed = !pref.value?.blocked && supportsCollectiveSms(phone, smsSendingCountries(env));
    if (input.purpose === 'enrollment') allowed &&= input.channel === 'sms' && member?.value?.marketing_consent_version === marketingConsentVersion
      && member.value.marketing_consented_at === input.key && (!pref.value?.lastStop || input.key > pref.value.lastStop);
    if (input.purpose === 'campaign') allowed &&= !!input.campaign?.startedAt && !!member?.value && eligible(env, member.value, pref.value, input.campaign.audience, input.campaign.startedAt);
    if (input.purpose === 'decision') allowed &&= !!member?.value?.sms_consented_at && !!member.value.sms_consent_version && member.value.notice_id === input.key && ['declined','invited'].includes(member.value.status);
    if (input.purpose === 'reply' && pref.value?.lastStop) allowed &&= !!input.incomingAt && input.incomingAt > pref.value.lastStop;
    if (allowed && !twilioConfiguration(env)[input.channel]) return {...initial, status: 'not-configured'};
    const pointer = await readField<string>(env, 'msg_lookup', id);
    if (pointer.value && (!existing.value || pointer.value !== kind)) continue;
    const claimed: Delivery = {...initial, status: allowed ? 'submitting' : 'suppressed'};
    const guards: Field<unknown>[] = [{...pref, value: pref.value ?? initialPreference}];
    if (!pointer.value) {
      guards.push({...pointer, value: kind});
      if (input.purpose === 'reply' && input.inReplyTo) {
        const thread = await readField<string[]>(env, 'msg_replies', input.inReplyTo);
        // Keep the eight most recent replies inline. The direct delivery
        // history retains all messages, including older replies.
        guards.push({...thread, value: [...(thread.value ?? []).slice(-7), id]});
      }
    }
    if (member?.value) guards.push(member);
    if (!await writeFields(env, [{...existing, value: claimed}, ...guards])) continue;
    if (!allowed) return claimed;
    let result: Awaited<ReturnType<typeof sendTwilioMessage>>;
    try { result = await sendTwilioMessage(env, {phone, body: input.body, channel: input.channel, deliveryId: id}); }
    catch { result = {state: 'unknown'}; }
    return settle(env, kind, id, result.state === 'accepted' ? result.sid : null,
      result.state, result.state === 'rejected' ? result.code : null, null);
  }
  throw busy();
}

const ranks: Record<Status, number> = {
  'not-configured': 0, submitting: 0, unknown: 1, accepted: 2, queued: 3, sending: 4, sent: 5,
  rejected: 6, failed: 6, undelivered: 6, canceled: 6, delivered: 7, read: 8, suppressed: 9,
};
async function settle(env: Env, kind: string, id: string, sid: string | null, status: Status, errorCode: string | null, channel: Channel | null) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const field = await readField<Delivery>(env, kind, id);
    const row = field.value;
    if (!row) throw new MessagingError('Delivery record is unavailable.', 503);
    if ((row.sid && sid && row.sid !== sid) || ranks[status] < ranks[row.status]) return row;
    if (row.status === status && (!sid || row.sid === sid) && (!channel || row.actualChannel === channel) && (!errorCode || row.errorCode === errorCode)) return row;
    const updated = {...row, status, sid: sid || row.sid, errorCode, actualChannel: channel || row.actualChannel, updatedAt: iso()};
    const writes: Field<unknown>[] = [{...field, value: updated}];
    if ((errorCode === '21610' || errorCode === '30630') && row.errorCode !== errorCode) {
      const pref = await readField<Preference>(env, 'msg_consent', await recordKey(row.phone));
      writes.push({...pref, value: {blocked: true, lastStop: iso()}});
    }
    if (await writeFields(env, writes)) return updated;
  }
  throw busy();
}

export async function recordTwilioStatus(env: Env, data: {deliveryId: string; sid: string; status: string; errorCode: string | null; channel: Channel | null}) {
  if (!hex.test(data.deliveryId) || !sidPattern.test(data.sid)) return;
  if (!['accepted','queued','sending','sent','delivered','read','failed','undelivered','canceled'].includes(data.status)) return;
  const pointer = await readField<string>(env, 'msg_lookup', data.deliveryId);
  if (!pointer.value) return;
  await settle(env, pointer.value, data.deliveryId, data.sid, data.status as Status, data.errorCode, data.channel);
}

export async function recordTwilioInbound(env: Env, data: Omit<InboxMessage, 'createdAt'>) {
  const phone = normalizeCollectivePhone(data.phone);
  if (!phone || !sidPattern.test(data.sid)) throw new MessagingError('Invalid incoming message.');
  const row: InboxMessage = {...data, body: data.body.slice(0, 3200), phone, createdAt: iso()};
  for (let attempt = 0; attempt < 4; attempt++) {
    const field = await readField<InboxMessage>(env, 'msg_inbox', data.sid);
    if (field.value) return;
    const writes: Field<unknown>[] = [{...field, value: row}];
    if (data.optOut === 'STOP' || data.optOut === 'START') {
      const pref = await readField<Preference>(env, 'msg_consent', await recordKey(phone));
      writes.push({...pref, value: {blocked: data.optOut === 'STOP', lastStop: data.optOut === 'STOP' ? row.createdAt : pref.value?.lastStop ?? null}});
    }
    if (await writeFields(env, writes)) return;
  }
  throw busy();
}

export async function replyToInbound(env: Env, input: {sid: string; body: string; requestId: string; staffId: string}) {
  const body = input.body.trim();
  if (!sidPattern.test(input.sid) || !uuid.test(input.requestId) || !input.staffId || !body || body.length > 1600) throw new MessagingError('Enter a reply of 1–1600 characters.');
  const incoming = (await readField<InboxMessage>(env, 'msg_inbox', input.sid)).value;
  if (!incoming || incoming.optOut || !incoming.body.trim()) throw new MessagingError('Select an incoming conversation to reply.', 409);
  return dispatchMessage(env, {purpose: 'reply', key: input.sid + '/' + input.requestId, phone: incoming.phone, channel: 'sms', body, staffId: input.staffId, incomingAt: incoming.createdAt, inReplyTo: input.sid});
}
