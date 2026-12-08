import {readField, readRosterPage, recordKey, writeFields, type Field} from './collective-shopify.server';
import {publishKlaviyoDecision} from './collective-klaviyo.server';
import {collectiveSmsConsentVersion, normalizeCollectivePhone} from './collective-phone';

declare global {
  interface Env {
    FORMAL_STAFF_USER_IDS?: string;
    FORMAL_SITE_ORIGIN?: string;
  }
}

export const memberStatuses = ['pending', 'invited', 'active', 'declined', 'revoked'] as const;
export type MemberStatus = typeof memberStatuses[number];
export type ReviewAction = 'approve' | 'hold' | 'decline' | 'resend' | 'revoke' | 'retry-notice';

type Delivery = 'pending' | 'dispatching' | 'queued' | 'not-configured';
interface Member {
  id: string;
  phone: string;
  status: MemberStatus;
  revision: number;
  created_at: string;
  sms_consented_at: string;
  sms_consent_version: string;
  klaviyo_profile_id: string | null;
  clerk_user_id: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  invite_locator: string | null;
  invite_digest: string | null;
  invite_expires_at: string | null;
  notice_id: string | null;
  notice_decision: 'approved' | 'declined' | null;
  notice_delivery: Delivery | null;
  notice_claim: string | null;
  lease_id: string | null;
  lease_expires_at: number;
}
type Identity = {recordId: string; active: boolean};
type ClaimPointer = {recordId: string};
type RateBucket = {hour: number; visitors: Record<string, number>};
type DisplayMember = Pick<Member, 'id' | 'phone' | 'status' | 'revision' | 'created_at' | 'reviewed_at' | 'notice_delivery' | 'invite_expires_at'>;
const hexKey = /^[0-9a-f]{64}$/;
export class ReviewConflict extends Error {}
const stale = () => new ReviewConflict('This application changed. Refresh and review its current status.');

function phoneNumber(raw: string) {
  const phone = normalizeCollectivePhone(raw);
  if (!phone) throw new Error('Invalid application phone.');
  return phone;
}

const noNotice = {notice_id: null, notice_decision: null, notice_delivery: null, notice_claim: null, lease_id: null, lease_expires_at: 0};
const noInvite = {invite_digest: null, invite_expires_at: null};

function newMember(id: string, phone: string): Member {
  const now = new Date().toISOString();
  return {id, phone, status: 'pending', revision: 0, created_at: now, sms_consented_at: now, sms_consent_version: collectiveSmsConsentVersion,
    reviewed_at: null, reviewed_by: null, clerk_user_id: null, klaviyo_profile_id: null, invite_locator: null, ...noInvite, ...noNotice};
}

export async function submitPublicApplication(env: Env, rawPhone: string, visitorKey: string): Promise<boolean> {
  const phone = phoneNumber(rawPhone);
  if (!hexKey.test(visitorKey)) throw new Error('Invalid application visitor.');
  const id = await recordKey(phone);
  // Only short-lived daily pseudonyms are counted; the 256 hourly buckets have bounded size.
  for (let attempt = 0; attempt < 4; attempt++) {
    const [slot, record] = await Promise.all([readField<RateBucket>(env, 'sms_rate', `bucket_${visitorKey.slice(0, 2)}`), readField<Member>(env, 'sms_members', id)]);
    const hour = Math.floor(Date.now() / 3_600_000);
    const visitors = slot.value?.hour === hour ? slot.value.visitors : {};
    const count = visitors[visitorKey] ?? 0;
    if (count >= 6 || (count === 0 && Object.keys(visitors).length >= 500)) return false;
    const writes: Field<unknown>[] = [{...slot, value: {hour, visitors: {...visitors, [visitorKey]: count + 1}}}];
    if (!record.value) writes.push({...record, value: newMember(id, phone)});
    if (await writeFields(env, writes)) return true;
  }
  throw new Error('Application storage is busy.');
}

export async function recordApplication(env: Env, input: {phone: string; klaviyoProfileId?: string}) {
  const phone = phoneNumber(input.phone);
  const id = await recordKey(phone);
  for (let attempt = 0; attempt < 4; attempt++) {
    const field = await readField<Member>(env, 'sms_members', id);
    const row = field.value;
    if (row && (!input.klaviyoProfileId || row.klaviyo_profile_id)) return;
    const member = row ? {...row, revision: row.revision + 1} : newMember(id, phone);
    if (await writeFields(env, [{...field, value: {...member, klaviyo_profile_id: input.klaviyoProfileId ?? null}}])) return;
  }
  throw new Error('Application storage is busy.');
}

export async function hasActiveMembership(env: Env, userId: string, rawPhone: string): Promise<boolean> {
  const phone = normalizeCollectivePhone(rawPhone);
  if (!userId || !phone) return false;
  const [field, id] = await Promise.all([recordKey(userId).then(key => readField<Identity>(env, 'sms_identities', key)), recordKey(phone)]);
  return field.value?.active === true && field.value.recordId === id;
}

function validInvite(row: Member | null, digest: string) {
  return row?.status === 'invited' && !!row.sms_consented_at && !!row.sms_consent_version &&
    row.invite_digest === digest && !!row.invite_expires_at && Date.parse(row.invite_expires_at) > Date.now();
}

// The first 128 bits only locate a private row. The second 128 bits rotate on every resend.
export async function getInvitationPhone(env: Env, claim: string): Promise<string | null> {
  if (!hexKey.test(claim)) return null;
  const [pointer, digest] = await Promise.all([readField<ClaimPointer>(env, 'sms_claims', claim.slice(0, 32)), recordKey(claim)]);
  if (!pointer.value || !hexKey.test(pointer.value.recordId)) return null;
  const {value} = await readField<Member>(env, 'sms_members', pointer.value.recordId);
  return value && validInvite(value, digest) ? value.phone : null;
}

export async function redeemMembership(env: Env, identity: {userId: string; phone: string; invitationKey: string | null}): Promise<boolean> {
  const {userId, invitationKey} = identity;
  const phone = normalizeCollectivePhone(identity.phone);
  if (!userId || !phone) return false;
  if (!invitationKey || !hexKey.test(invitationKey)) return hasActiveMembership(env, userId, phone);
  const [id, userKey, digest] = await Promise.all([recordKey(phone), recordKey(userId), recordKey(invitationKey)]);
  const [field, binding] = await Promise.all([readField<Member>(env, 'sms_members', id), readField<Identity>(env, 'sms_identities', userKey)]);
  const row = field.value;
  if (binding.value?.active) return binding.value.recordId === id;
  if (!row || row.phone !== phone || !validInvite(row, digest) || (binding.value && binding.value.recordId !== id)) return false;
  const active = {...row, ...noInvite, notice_claim: null, status: 'active', clerk_user_id: userId, revision: row.revision + 1};
  if (await writeFields(env, [{...field, value: active}, {...binding, value: {recordId: id, active: true}}])) return true;
  return hasActiveMembership(env, userId, phone);
}

export const rosterPageSize = 25;
export async function listApplications(env: Env, status: MemberStatus, after: string | null): Promise<{rows: DisplayMember[]; next: string | null}> {
  const rows: DisplayMember[] = [];
  let cursor = after;
  for (let batch = 0; batch < 4; batch++) {
    const page = await readRosterPage<Member>(env, cursor);
    for (const [index, item] of page.rows.entries()) {
      const row = item.member;
      if (row.status !== status || !row.sms_consented_at || !row.sms_consent_version || !row.phone) continue;
      const {id, phone, revision, created_at, reviewed_at, notice_delivery, invite_expires_at} = row;
      rows.push({id, phone, status, revision, created_at, reviewed_at, notice_delivery, invite_expires_at});
      if (rows.length === rosterPageSize) return {rows, next: index + 1 < page.rows.length || page.hasNextPage ? item.cursor : null};
    }
    if (!page.hasNextPage || !page.endCursor) return {rows, next: null};
    cursor = page.endCursor;
  }
  return {rows, next: cursor};
}

async function saveMember(env: Env, field: Field<Member>, patch: Partial<Member>, also: Field<unknown>[] = []) {
  if (!field.value) throw stale();
  const next = {...field.value, ...patch, revision: field.value.revision + 1};
  if (!await writeFields(env, [{...field, value: next}, ...also])) throw stale();
  return next;
}

function activationUrl(env: Env, claim: string) {
  const origin = new URL(env.FORMAL_SITE_ORIGIN || '');
  if (origin.protocol !== 'https:' || origin.username || origin.password || origin.href !== origin.origin + '/') throw new Error('Invalid account setup origin.');
  if (import.meta.env?.VITE_FORMAL_PREVIEW === 'true' && ['desertformal.com','www.desertformal.com'].includes(origin.hostname)) throw new Error('Set a preview-specific account setup origin.');
  const target = new URL('/network/activate', origin.origin);
  target.searchParams.set('claim', claim);
  return target.href;
}

function randomHex() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function dispatchDecision(env: Env, id: string, noticeId: string): Promise<string> {
  const field = await readField<Member>(env, 'sms_members', id);
  const row = field.value;
  if (!row || !row.notice_decision || !row.reviewed_at || row.notice_id !== noticeId) throw stale();
  if (row.notice_delivery === 'queued') return 'The SMS event is already queued.';
  if (row.lease_id && row.lease_expires_at > Date.now()) throw new ReviewConflict('The SMS event is being submitted. Refresh shortly.');
  let event;
  const common = {phone: row.phone, changeId: noticeId, occurredAt: row.reviewed_at};
  if (row.notice_decision === 'approved') {
    if (!row.notice_claim || !validInvite(row, await recordKey(row.notice_claim))) throw new ReviewConflict('Use resend to issue a fresh invitation.');
    event = {...common, decision: 'approved' as const, activationUrl: activationUrl(env, row.notice_claim)};
  } else {
    if (row.status !== 'declined') throw stale();
    event = {...common, decision: 'declined' as const};
  }
  const leaseId = crypto.randomUUID();
  await saveMember(env, field, {lease_id: leaseId, lease_expires_at: Date.now() + 60_000, notice_delivery: 'dispatching'});
  let delivery: Delivery;
  try {
    delivery = await publishKlaviyoDecision(env, event);
  } catch {
    delivery = 'pending';
  }
  // An unrelated intake update may race this receipt. Never attach it to a newer decision.
  for (let attempt = 0; attempt < 4; attempt++) {
    const latest = await readField<Member>(env, 'sms_members', id);
    if (latest.value?.lease_id !== leaseId || latest.value.notice_id !== noticeId) return 'The application changed during submission. Refresh for its current status.';
    const next = {...latest.value, revision: latest.value.revision + 1, lease_id: null, lease_expires_at: 0, notice_delivery: delivery,
      notice_claim: delivery === 'queued' ? null : latest.value.notice_claim};
    if (!await writeFields(env, [{...latest, value: next}])) continue;
    if (delivery === 'queued') return 'Decision saved. Klaviyo queued the SMS event.';
    return delivery === 'not-configured' ? 'Decision saved. SMS delivery needs configuration.' : 'Decision saved. Retry the SMS event.';
  }
  throw stale();
}

export async function reviewApplication(env: Env, input: {id: string; revision: number; action: ReviewAction; staffId: string}): Promise<string> {
  if (!hexKey.test(input.id) || !Number.isSafeInteger(input.revision) || input.revision < 0) throw new ReviewConflict('Invalid application.');
  const field = await readField<Member>(env, 'sms_members', input.id);
  const row = field.value;
  if (!row || row.revision !== input.revision || !row.sms_consented_at || !row.sms_consent_version || !normalizeCollectivePhone(row.phone)) throw stale();
  const reviewed = {reviewed_at: new Date().toISOString(), reviewed_by: input.staffId};
  const invalid = () => new ReviewConflict('This action is unavailable for the current membership status.');
  switch (input.action) {
    case 'hold':
      if (row.status !== 'pending') throw invalid();
      await saveMember(env, field, reviewed);
      return 'Held for review.';
    case 'approve':
    case 'resend': {
      if (row.status !== (input.action === 'approve' ? 'pending' : 'invited')) throw invalid();
      if (row.lease_id && row.lease_expires_at > Date.now()) throw new ReviewConflict('The previous SMS event is being submitted. Refresh shortly.');
      const locator = row.invite_locator || randomHex();
      const claim = locator + randomHex();
      activationUrl(env, claim);
      const extras: Field<unknown>[] = [];
      if (!row.invite_locator) {
        const pointer = await readField<ClaimPointer>(env, 'sms_claims', locator);
        if (pointer.value) throw stale();
        extras.push({...pointer, value: {recordId: row.id}});
      }
      const noticeId = crypto.randomUUID();
      await saveMember(env, field, {...reviewed, ...noNotice, status: 'invited', invite_locator: locator, invite_digest: await recordKey(claim),
        invite_expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        notice_id: noticeId, notice_decision: 'approved', notice_delivery: 'pending', notice_claim: claim}, extras);
      return dispatchDecision(env, row.id, noticeId);
    }
    case 'decline': {
      if (row.status !== 'pending') throw invalid();
      const noticeId = crypto.randomUUID();
      await saveMember(env, field, {...reviewed, ...noNotice, status: 'declined', notice_id: noticeId, notice_decision: 'declined', notice_delivery: 'pending'});
      return dispatchDecision(env, row.id, noticeId);
    }
    case 'revoke': {
      if (row.status !== 'invited' && row.status !== 'active') throw invalid();
      const extras: Field<unknown>[] = [];
      if (row.status === 'active' && row.clerk_user_id) {
        const binding = await readField<Identity>(env, 'sms_identities', await recordKey(row.clerk_user_id));
        if (binding.value?.recordId === row.id) extras.push({...binding, value: {recordId: row.id, active: false}});
      }
      await saveMember(env, field, {...reviewed, ...noInvite, ...noNotice, status: 'revoked'}, extras);
      return 'Access revoked.';
    }
    case 'retry-notice':
      if (!row.notice_id || (row.status !== 'declined' && row.status !== 'invited')) throw invalid();
      return dispatchDecision(env, row.id, row.notice_id);
    default:
      throw invalid();
  }
}
