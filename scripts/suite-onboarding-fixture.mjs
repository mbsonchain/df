import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

// All provider requests in the integration harness are intercepted.
export async function checkOnboardingCopy({siteRequest, apply, member, fields, outgoing, staff, applicant, env, origin, assertGated}) {
  const page = '/admin/onboarding';
  const editor = () => siteRequest(page, {user: staff});
  async function revision() {
    const screen = await editor();
    assert.equal(screen.status, 200);
    assert.match(screen.headers.get('cache-control') ?? '', /no-store/);
    const html = await screen.text();
    const input = html.match(/<input\b(?=[^>]*\bname="revision")[^>]*>/)?.[0];
    const value = input?.match(/\bvalue="([^"]*)"/)?.[1];
    assert.notEqual(value, undefined, 'Editor must include its revision for a plain HTML form');
    assert.ok(html.includes('[personal invitation link]'), 'Preview shows a placeholder in place of a personal link');
    assert.doesNotMatch(html, /\/network\/activate\?claim=[a-f0-9]{64}/);
    return value;
  }
  const save = (form, options = {}) => siteRequest(page, {user: staff, form, ...options});
  const first = {revision: await revision(), approved: 'Your place in the collective is ready.', declined: 'We have finished reviewing your application.'};
  for (const dashboard of ['/admin/messaging', '/admin/collective']) {
    const html = await (await siteRequest(dashboard, {user: staff})).text();
    assert.ok(html.includes('href="/admin/onboarding"'), `Onboarding editor should be reachable from ${dashboard}`);
  }
  await assertGated(page);
  await assertGated(page, applicant);
  assert.equal((await save(first, {user: applicant})).status, 403);
  assert.equal((await save(first, {headers: {origin: 'https://other.invalid'}})).status, 403);
  assert.equal((await save({...first, approved: ' '})).status, 422);
  const initialMessages = outgoing.length;
  assert.ok([200, 303].includes((await save(first)).status));
  assert.equal((await save({...first, declined: 'Stale change.'})).status, 409);
  assert.equal(outgoing.length, initialMessages, 'Saving templates never sends messages');

  const approved = {phone: '+12025550195'};
  const declined = {phone: '+12025550196'};
  const review = (person, intent, requestEnv = env) => {
    const row = member(person);
    return siteRequest('/admin/collective', {user: staff, requestEnv, form: {id: row.id, revision: String(row.revision), intent}});
  };
  assert.equal((await apply(approved, false)).status, 204);
  assert.equal((await apply(declined, false)).status, 204);
  assert.equal((await review(approved, 'approve', {...env, FORMAL_TWILIO_LIVE_SENDS: 'false'})).status, 200);
  assert.equal(member(approved).notice_delivery, 'not-configured');
  const second = {revision: await revision(), approved: 'Welcome to the new season.', declined: 'Thank you for sharing your interest in FORMAL.'};
  assert.ok([200, 303].includes((await save(second)).status));
  assert.equal(outgoing.length, initialMessages);
  assert.equal((await review(approved, 'retry-notice')).status, 200);
  const invitation = outgoing.at(-1).params.get('Body');
  assert.match(invitation, /^FORMAL: /);
  assert.ok(invitation.includes(first.approved) && !invitation.includes(second.approved));
  assert.match(invitation, /7 days/i);
  assert.match(invitation, /Reply STOP to opt out\.$/);
  const claimUrl = new URL(invitation.match(/https?:\/\/[^\s]+/)?.[0]);
  assert.equal(claimUrl.origin, origin);
  assert.equal(claimUrl.pathname, '/network/activate');
  assert.match(claimUrl.searchParams.get('claim'), /^[a-f0-9]{64}$/);

  assert.equal((await review(declined, 'decline')).status, 200);
  const decision = outgoing.at(-1).params.get('Body');
  assert.ok(decision.startsWith('FORMAL: ') && decision.includes(second.declined));
  assert.match(decision, /Reply STOP to opt out\.$/);
  assert.doesNotMatch(decision, /\/network\/activate/);

  // Reconstruct a pending pre-template notice in the simulated store.
  const legacy = member(declined);
  delete legacy.notice_copy;
  legacy.notice_id = randomUUID();
  legacy.notice_delivery = 'pending';
  const storage = [...fields.values()].find(f => f.namespace.endsWith('_sms_members') && f.key === legacy.id);
  storage.value = JSON.stringify(legacy);
  assert.equal((await review(declined, 'retry-notice')).status, 200);
  const legacyText = outgoing.at(-1).params.get('Body');
  assert.equal(legacyText, 'FORMAL: thank you for applying to the collective. We are unable to offer you membership at this time. Reply STOP to opt out.');
  return second.approved;
}
