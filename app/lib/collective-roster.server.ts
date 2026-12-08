import {readField, readRosterPage, recordKey, writeFields, type Field} from './collective-shopify.server';
import {publishKlaviyoDecision} from './collective-klaviyo.server';

declare global {
  interface Env {
    FORMAL_STAFF_USER_IDS?: string;
    FORMAL_SITE_ORIGIN?: string;
  }
}

export const memberStatuses = ['pending', 'invited', 'active', 'declined', 'revoked'] as const;
export type MemberStatus = typeof memberStatuses[number];
export type ReviewAction = 'approve' | 'hold' | 'decline' | 'resend' | 'revoke' | 'retry-notice';

interface Member {
  clerk_user_id: string | null;
  klaviyo_profile_id: string | null;
  id: string;
  email: string;
  phone: string | null;
  status: MemberStatus;
  revision: number;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  invitation_delivery: 'sending' | 'sent' | 'failed' | null;
  invite_key: string | null;
  invite_expires_at: string | null;
  clerk_invitation_id: string | null;
  notice_id: string | null;
  notice_decision: 'approved' | 'declined' | null;
  notice_delivery: 'pending' | 'queued' | 'not-configured' | null;
}

function normalizedEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254) throw new Error('Invalid application email.');
  return email;
}

type Identity = {recordId: string; active: boolean};
type RateBucket = {hour: number; visitors: Record<string, number>};
type DisplayMember = Pick<Member, 'id' | 'email' | 'phone' | 'status' | 'revision' | 'created_at' | 'reviewed_at' | 'invitation_delivery' | 'notice_delivery'>;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const hexKey = /^[0-9a-f]{64}$/;
const dayMs = 86_400_000;

export class ReviewConflict extends Error {}

function newMember(id: string, email: string): Member {
  return {id, email, phone: null, status: 'pending', revision: 0, created_at: new Date().toISOString(), reviewed_at: null, reviewed_by: null,
    invitation_delivery: null, invite_key: null, invite_expires_at: null, clerk_invitation_id: null,
    notice_id: null, notice_decision: null, notice_delivery: null, clerk_user_id: null, klaviyo_profile_id: null};
}

export async function submitPublicApplication(env: Env, rawEmail: string, visitorKey: string): Promise<boolean> {
  const email = normalizedEmail(rawEmail);
  if (!hexKey.test(visitorKey)) throw new Error('Invalid application visitor.');
  const id = await recordKey(email);
  // 256 fixed slots recycle hourly. Only a short-lived daily pseudonym reaches Shopify.
  for (let attempt = 0; attempt < 4; attempt++) {
    const [slot, record] = await Promise.all([readField<RateBucket>(env, 'rate', `bucket_${visitorKey.slice(0, 2)}`), readField<Member>(env, 'members', id)]);
    const hour = Math.floor(Date.now() / 3_600_000);
    const visitors = slot.value?.hour === hour ? slot.value.visitors : {};
    const count = visitors[visitorKey] ?? 0;
    if (count >= 6 || (count === 0 && Object.keys(visitors).length >= 500)) return false;
    const fields: Field<unknown>[] = [{...slot, value: {hour, visitors: {...visitors, [visitorKey]: count + 1}}}];
    if (!record.value) fields.push({...record, value: newMember(id, email)});
    if (await writeFields(env, fields)) return true;
  }
  throw new Error('Application storage is busy.');
}

export async function recordApplication(env: Env, input: {email: string; phone?: string; klaviyoProfileId?: string}) {
  const email = normalizedEmail(input.email);
  const id = await recordKey(email);
  for (let attempt = 0; attempt < 4; attempt++) {
    const field = await readField<Member>(env, 'members', id);
    const row = field.value;
    if (row && (!input.klaviyoProfileId || row.klaviyo_profile_id)) return;
    const member = row ? {...row, revision: row.revision + 1} : {...newMember(id, email), phone: input.phone ?? null};
    if (await writeFields(env, [{...field, value: {...member, klaviyo_profile_id: input.klaviyoProfileId ?? null}}])) return;
  }
  throw new Error('Application storage is busy.');
}

export async function hasActiveMembership(env: Env, userId: string): Promise<boolean> {
  const field = await readField<Identity>(env, 'identities', await recordKey(userId));
  return field.value?.active === true;
}

export async function redeemMembership(env: Env, identity: {userId: string; email: string; invitationKey: string | null}): Promise<boolean> {
  const {userId, invitationKey} = identity;
  if (!invitationKey || !uuid.test(invitationKey)) return hasActiveMembership(env, userId);
  const [id, userKey] = await Promise.all([recordKey(normalizedEmail(identity.email)), recordKey(userId)]);
  const [field, binding] = await Promise.all([readField<Member>(env, 'members', id), readField<Identity>(env, 'identities', userKey)]);
  const member = field.value;
  if (binding.value?.active) return true;
  if (!member || member.status !== 'invited' || member.invite_key !== invitationKey || !member.invite_expires_at || Date.parse(member.invite_expires_at) <= Date.now()) return false;
  if (binding.value && binding.value.recordId !== id) return false;
  const active = {...member, status: 'active', clerk_user_id: userId, revision: member.revision + 1};
  if (await writeFields(env, [{...field, value: active}, {...binding, value: {recordId: id, active: true}}])) return true;
  // A concurrent redemption may already have completed; a revocation always wins a stale write.
  return hasActiveMembership(env, userId);
}

export const rosterPageSize = 25;
export async function listApplications(env: Env, status: MemberStatus, after: string | null): Promise<{rows: DisplayMember[]; next: string | null}> {
  const rows: DisplayMember[] = [];
  let cursor = after;
  // Bound each page request on a sparse status. A cursor resumes the scan across a larger roster.
  for (let batch = 0; batch < 4; batch++) {
    const page = await readRosterPage<Member>(env, cursor);
    for (const [index, item] of page.rows.entries()) {
      const row = item.member;
      if (row.status !== status) continue;
      const {id, email, phone, status: state, revision, created_at, reviewed_at, invitation_delivery, notice_delivery} = row;
      rows.push({id, email, phone, status: state, revision, created_at, reviewed_at, invitation_delivery, notice_delivery});
      if (rows.length === rosterPageSize) return {rows, next: index + 1 < page.rows.length || page.hasNextPage ? item.cursor : null};
    }
    if (!page.hasNextPage || !page.endCursor) return {rows, next: null};
    cursor = page.endCursor;
  }
  return {rows, next: cursor};
}

async function updateMember(env: Env, old: Member, patch: Partial<Member>): Promise<Member> {
  const field = await readField<Member>(env, 'members', old.id);
  const stale = () => new ReviewConflict('This application changed. Refresh and review its current status.');
  if (field.value?.revision !== old.revision) throw stale();
  const next = {...field.value, ...patch, revision: old.revision + 1};
  const fields: Field<unknown>[] = [{...field, value: next}];
  if (next.status === 'revoked' && field.value.clerk_user_id) {
    const binding = await readField<Identity>(env, 'identities', await recordKey(field.value.clerk_user_id));
    if (binding.value?.recordId === old.id) fields.push({...binding, value: {recordId: old.id, active: false}});
  }
  if (!await writeFields(env, fields)) throw stale();
  return next;
}

async function updateMatching(env: Env, id: string, matches: (row: Member) => boolean, patch: Partial<Member>): Promise<Member | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const field = await readField<Member>(env, 'members', id);
    if (!field.value || !matches(field.value)) return null;
    const next = {...field.value, ...patch, revision: field.value.revision + 1};
    if (await writeFields(env, [{...field, value: next}])) return next;
  }
  throw new ReviewConflict('The application is busy. Refresh to see its current status.');
}

async function retireInvitation(env: Env, invitationId: string | null) {
  if (!invitationId) return;
  const result = await fetch(`https://api.clerk.com/v1/invitations/${encodeURIComponent(invitationId)}/revoke`, {
    method: 'POST', headers: {Authorization: `Bearer ${env.CLERK_SECRET_KEY}`}, redirect: 'error',
  });
  // Already accepted, expired, or revoked tickets cannot grant access through a retired roster key.
  if (!result.ok && ![400,404,422].includes(result.status)) throw new Error('Could not retire the previous invitation.');
}

function activationUrl(env: Env, claim?: string | null) {
  const origin = new URL(env.FORMAL_SITE_ORIGIN || 'https://desertformal.com');
  if (origin.protocol !== 'https:' || origin.username || origin.password) throw new Error('Invalid invitation return origin.');
  const target = new URL('/network/activate', origin.origin);
  if (claim) target.searchParams.set('claim', claim);
  return target.href;
}

async function issueInvitation(env: Env, row: Member, oldId: string | null) {
  // Reserving a new key in the database invalidates the old invite even if its provider call fails.
  let providerId: string;
  const sameInvite = (member: Member) => member.invite_key === row.invite_key;
  try {
    await retireInvitation(env, oldId);
    const result = await fetch('https://api.clerk.com/v1/invitations', {
      method: 'POST', redirect: 'error',
      headers: {Authorization: `Bearer ${env.CLERK_SECRET_KEY}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({email_address: row.email, public_metadata: {formalInvitationKey: row.invite_key}, redirect_url: activationUrl(env, row.invite_key), expires_in_days: 7, ignore_existing: true, notify: true}),
    });
    if (!result.ok) throw new Error('Invitation provider declined the request.');
    const invitation = await result.json() as {id?: string};
    if (!invitation.id) throw new Error('Invitation provider did not return an ID.');
    providerId = invitation.id;
  } catch {
    await updateMatching(env, row.id, sameInvite, {invitation_delivery: 'failed'});
    return 'The invitation could not be confirmed. Use resend to issue a fresh link.';
  }
  const updated = await updateMatching(env, row.id, sameInvite, {clerk_invitation_id: providerId, invitation_delivery: 'sent'});
  if (!updated) {
    await retireInvitation(env, providerId);
    return 'The application changed while the invitation was being sent.';
  }
  return sendDecisionNotice(env, updated);
}

async function sendDecisionNotice(env: Env, row: Member): Promise<string> {
  if (!row.notice_id || !row.notice_decision || row.notice_delivery === 'queued') return 'Saved.';
  if (row.notice_decision === 'approved' && row.invitation_delivery !== 'sent') throw new ReviewConflict('Send the account invitation first.');
  let delivery: 'pending' | 'queued' | 'not-configured';
  try {
    delivery = await publishKlaviyoDecision(env, {email: row.email, decision: row.notice_decision, changeId: row.notice_id});
  } catch {
    delivery = 'pending';
  }
  await updateMatching(env, row.id, member => member.notice_id === row.notice_id && member.notice_delivery !== 'queued', {notice_delivery: delivery});
  if (delivery === 'queued') return 'Saved. The Klaviyo event was submitted.';
  return delivery === 'not-configured' ? 'Saved. Klaviyo decision events are not configured yet.' : 'Saved. The Klaviyo decision notice can be retried.';
}

export async function reviewApplication(env: Env, input: {id: string; revision: number; action: ReviewAction; staffId: string}): Promise<string> {
  if (!hexKey.test(input.id) || !Number.isSafeInteger(input.revision) || input.revision < 0) throw new ReviewConflict('Invalid application.');
  const row = (await readField<Member>(env, 'members', input.id)).value;
  if (!row || row.revision !== input.revision) throw new ReviewConflict('This application changed. Refresh and review its current status.');
  const reviewed = {reviewed_at: new Date().toISOString(), reviewed_by: input.staffId};
  const invalid = () => new ReviewConflict('This action is unavailable for the current membership status.');
  switch (input.action) {
    case 'hold':
      if (row.status !== 'pending') throw invalid();
      await updateMember(env, row, reviewed);
      return 'Held for review.';
    case 'decline': {
      if (row.status !== 'pending') throw invalid();
      const declined = await updateMember(env, row, {...reviewed, status: 'declined', notice_id: crypto.randomUUID(), notice_decision: 'declined', notice_delivery: 'pending'});
      return sendDecisionNotice(env, declined);
    }
    case 'approve':
    case 'resend': {
      if (row.status !== (input.action === 'approve' ? 'pending' : 'invited')) throw invalid();
      if (row.invitation_delivery === 'sending' && row.reviewed_at && Date.now() - Date.parse(row.reviewed_at) < 120_000) throw new ReviewConflict('An invitation is being sent. Try again shortly.');
      if (!env.CLERK_SECRET_KEY) throw new Error('The invitation service is not configured.');
      activationUrl(env);
      const notice = input.action === 'approve' ? {notice_id: crypto.randomUUID(), notice_decision: 'approved' as const, notice_delivery: 'pending' as const} : {};
      const invited = await updateMember(env, row, {
        ...reviewed, ...notice, status: 'invited', invite_key: crypto.randomUUID(),
        invite_expires_at: new Date(Date.now() + 7 * dayMs).toISOString(), invitation_delivery: 'sending',
      });
      return issueInvitation(env, invited, row.clerk_invitation_id);
    }
    case 'revoke':
      if (row.status !== 'invited' && row.status !== 'active') throw invalid();
      await updateMember(env, row, {...reviewed, status: 'revoked', invite_key: null, invite_expires_at: null, invitation_delivery: null, notice_id: null, notice_decision: null, notice_delivery: null});
      try { await retireInvitation(env, row.clerk_invitation_id); } catch { return 'Access revoked. The old invite cannot activate a membership.'; }
      return 'Access revoked.';
    case 'retry-notice':
      return sendDecisionNotice(env, row);
    default:
      throw invalid();
  }
}
