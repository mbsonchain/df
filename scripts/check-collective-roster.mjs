// Exercise the real Oxygen service functions with in-memory provider responses only.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const source = await build({entryPoints: ['app/lib/collective-roster.server.ts'], bundle: true, format: 'esm', platform: 'node', write: false});
const {recordApplication, submitPublicApplication, listApplications, reviewApplication, redeemMembership, getInvitationPhone, hasActiveMembership, ReviewConflict} = await import(`data:text/javascript;base64,${Buffer.from(source.outputFiles[0].contents).toString('base64')}`);
const env = {FORMAL_SHOPIFY_SHOP: 'formal-test.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID: 'test-app', FORMAL_SHOPIFY_CLIENT_SECRET: 'test-secret', FORMAL_SITE_ORIGIN: 'https://formal.example', KLAVIYO_TEST_PRIVATE_API_KEY: 'test'};
const staffId = 'user_operator';
const phone = '+447700123123';

function fixtures(t) {
  const rows = [];
  const notices = [];
  const failures = {notice: false, pause: null};
  const fields = new Map();
  let sequence = 0;
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/admin/oauth/access_token') {
      assert.equal(url.hostname, env.FORMAL_SHOPIFY_SHOP);
      assert.equal(new URLSearchParams(options.body).get('grant_type'), 'client_credentials');
      return Response.json({access_token: 'test-token', expires_in: 86399});
    }
    const body = options.body && JSON.parse(options.body);
    if (url.hostname === 'a.klaviyo.com') {
      notices.push(body.data.attributes);
      if (failures.pause) await failures.pause();
      if (failures.notice) throw new Error('Simulated lost provider acknowledgement');
      return new Response(null, {status: 202});
    }
    assert.equal(url.hostname, env.FORMAL_SHOPIFY_SHOP);
    assert.equal(url.pathname, '/admin/api/2026-10/graphql.json');
    assert.equal(options.headers['X-Shopify-Access-Token'], 'test-token');
    const {query, variables} = body;
    if (query.startsWith('query CollectiveField(')) {
      const field = fields.get(`${variables.namespace}/${variables.key}`);
      return Response.json({data: {currentAppInstallation: {id: 'gid://shopify/AppInstallation/1', metafield: field ? {value: JSON.stringify(field.value), compareDigest: field.digest} : null}}});
    }
    if (query.startsWith('query CollectiveRosterPage(')) {
      const matches = [...fields.values()].filter(item => item.ns === variables.namespace).reverse();
      const start = variables.after ? Number(variables.after) + 1 : 0;
      const edges = matches.slice(start, start + 50).map((field, index) => ({cursor: String(index + start), node: {key: field.key, value: JSON.stringify(field.value)}}));
      return Response.json({data: {currentAppInstallation: {metafields: {edges, pageInfo: {hasNextPage: start + edges.length < matches.length, endCursor: edges.at(-1)?.cursor ?? null}}}}});
    }
    assert.match(query, /^mutation WriteCollectiveFields/);
    const writes = variables.metafields;
    const conflict = writes.some(item => item.compareDigest !== (fields.get(`${item.namespace}/${item.key}`)?.digest ?? null));
    if (!conflict) for (const item of writes) {
      assert.ok(item.namespace.startsWith('formal_preview_'));
      const key = `${item.namespace}/${item.key}`;
      const previous = fields.get(key);
      const value = Object.assign(previous?.value ?? {}, JSON.parse(item.value));
      fields.set(key, {key: item.key, ns: item.namespace, value, digest: `d${++sequence}`});
      if (!previous && item.namespace.endsWith('_members')) rows.push(value);
    }
    return Response.json({data: {metafieldsSet: {userErrors: conflict ? [{code: 'STALE_OBJECT'}] : []}}});
  });
  return {rows, fields, notices, failures, review(action, revision = rows[0].revision) {return reviewApplication(env, {id: rows[0].id, revision, action, staffId});}};
}

function claimFrom(event) {
  return new URL(event.properties.activation_url).searchParams.get('claim');
}

test('SMS approval, possession of the matching verified phone and single use bind one account', async t => {
  const {rows, notices, review} = fixtures(t);
  await recordApplication(env, {phone: '+44 7700 123123'});
  await recordApplication(env, {phone, klaviyoProfileId: 'test-profile'});
  assert.equal(rows.length, 1);
  const member = rows[0];
  assert.ok(member.sms_consented_at);
  assert.ok(member.sms_consent_version);
  assert.equal(member.klaviyo_profile_id, 'test-profile');
  await review('hold');
  assert.equal(member.status, 'pending');
  assert.equal(notices.length, 0);
  const decision = await review('approve');
  assert.match(decision, /queued/);
  assert.equal(member.notice_claim, null);
  const claim = claimFrom(notices[0]);
  assert.match(claim, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(member).includes(claim));
  assert.equal(await getInvitationPhone(env, claim), phone);
  assert.equal(await getInvitationPhone(env, claim.slice(0, 32) + 'b'.repeat(32)), null);
  const identity = {userId: 'user_a', phone, invitationKey: claim};
  assert.equal(await redeemMembership(env, {...identity, phone: '+447700123124'}), false);
  assert.equal(await redeemMembership(env, {...identity, invitationKey: null}), false);
  assert.equal(await hasActiveMembership(env, identity.userId, phone), false);
  const claims = await Promise.all([redeemMembership(env, identity), redeemMembership(env, {...identity, userId: 'user_b'})]);
  assert.equal(claims.filter(Boolean).length, 1);
  const winner = claims[0] ? 'user_a' : 'user_b';
  assert.equal(await redeemMembership(env, {...identity, userId: winner}), true);
  assert.equal(await getInvitationPhone(env, claim), null);
  assert.equal(await hasActiveMembership(env, winner, phone), true);
  assert.equal(await hasActiveMembership(env, winner, '+447700123124'), false);
  await review('revoke');
  assert.equal(await redeemMembership(env, {...identity, userId: winner}), false);
  assert.equal(await hasActiveMembership(env, winner, phone), false);
  await recordApplication(env, {phone});
  assert.equal(member.status, 'revoked');
});

test('a lost provider acknowledgement is retried using the same event, instant and link; resend rotates the proof', async t => {
  const {rows, notices, failures, review} = fixtures(t);
  await recordApplication(env, {phone});
  failures.notice = true;
  await review('approve');
  const row = rows[0];
  assert.equal(row.notice_delivery, 'pending');
  const first = claimFrom(notices[0]);
  assert.equal(await getInvitationPhone(env, first), phone);
  const publicView = await listApplications(env, 'invited', null);
  assert.ok(!JSON.stringify(publicView).includes(first));
  assert.ok(!Object.hasOwn(publicView.rows[0], 'notice_claim'));
  failures.notice = false;
  await review('retry-notice');
  assert.deepEqual(notices[0], notices[1]);
  assert.equal(row.notice_claim, null);
  await review('retry-notice');
  assert.equal(notices.length, 2);
  await review('resend');
  const fresh = claimFrom(notices[2]);
  assert.notEqual(fresh, first);
  assert.notEqual(notices[2].unique_id, notices[0].unique_id);
  assert.equal(await getInvitationPhone(env, first), null);
  assert.equal(await redeemMembership(env, {userId: 'user', phone, invitationKey: first}), false);
  row.invite_expires_at = '2020-01-01T00:00:00Z';
  assert.equal(await getInvitationPhone(env, fresh), null);
  assert.equal(await redeemMembership(env, {userId: 'user', phone, invitationKey: fresh}), false);
  await review('resend');
  assert.equal(await getInvitationPhone(env, claimFrom(notices[3])), phone);
});

test('decline queues only an SMS status event; duplicate intake preserves the decision', async t => {
  const {rows, notices, review} = fixtures(t);
  await recordApplication(env, {phone});
  await review('decline');
  assert.deepEqual(notices[0].properties, {decision: 'declined'});
  assert.deepEqual(notices[0].profile.data.attributes, {phone_number: phone});
  await recordApplication(env, {phone});
  assert.equal(rows[0].status, 'declined');
  await assert.rejects(() => review('approve'), ReviewConflict);
});

test('concurrent approvals and dispatch attempts produce one event; revocation wins an in-flight acknowledgement', async t => {
  const {rows, notices, failures, review} = fixtures(t);
  await recordApplication(env, {phone});
  const revision = rows[0].revision;
  const attempts = await Promise.allSettled([review('approve', revision), review('approve', revision)]);
  assert.deepEqual(attempts.map(result => result.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(notices.length, 1);
  let arrived, finish;
  const entered = new Promise(resolve => {arrived = resolve});
  const resume = new Promise(resolve => {finish = resolve});
  failures.pause = async () => {arrived(); await resume};
  const inFlight = review('resend');
  await entered;
  const claim = claimFrom(notices.at(-1));
  assert.equal(rows[0].notice_delivery, 'dispatching');
  await assert.rejects(() => review('retry-notice'), ReviewConflict);
  await assert.rejects(() => review('resend'), ReviewConflict);
  await review('revoke');
  finish();
  await inFlight;
  assert.equal(rows[0].status, 'revoked');
  assert.equal(rows[0].notice_delivery, null);
  assert.equal(await getInvitationPhone(env, claim), null);
  assert.equal(notices.length, 2);
});

test('public debit and normalized roster insert are atomic, deduplicated and bounded', async t => {
  const {rows} = fixtures(t);
  const visitor = 'a'.repeat(64);
  for (let n = 0; n < 6; n++) assert.equal(await submitPublicApplication(env, phone, visitor), true);
  assert.equal(await submitPublicApplication(env, '+447700123124', visitor), false);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].phone, phone);
});

test('old email-only records grant no access and do not enter SMS staff review', async t => {
  const {fields} = fixtures(t);
  const sha = async value => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('hex');
  const key = await sha('user_old');
  fields.set('formal_preview_identities/' + key, {digest: 'old', ns:'formal_preview_identities', key, value:{active:true, recordId:await sha('old@example.invalid')}});
  fields.set('formal_preview_members/old', {digest:'old',ns:'formal_preview_members',key:'old',value:{status:'invited',email:'old@example.invalid'}});
  assert.equal(await hasActiveMembership(env, 'user_old', phone), false);
  assert.equal(await getInvitationPhone(env, '5df62f19-5e1e-473f-a954-e19391c837f6'), null);
  assert.deepEqual((await listApplications(env, 'invited', null)).rows, []);
  await assert.rejects(() => recordApplication(env, {email:'old@example.invalid'}));
});

test('staff roster is paginated and only contains explicitly selected fields', async t => {
  fixtures(t);
  for (let i = 0; i < 31; i++) await recordApplication(env, {phone: '+447700123' + String(100 + i)});
  const first = await listApplications(env, 'pending', null);
  assert.equal(first.rows.length, 25);
  assert.equal(first.rows[0].phone, '+447700123130');
  assert.deepEqual(Object.keys(first.rows[0]).sort(), ['id','phone','status','revision','created_at','reviewed_at','notice_delivery','invite_expires_at'].sort());
  const last = await listApplications(env, 'pending', first.next);
  assert.equal(last.rows.length, 6);
  assert.equal(last.next, null);
});

test('retry recovers an expired delivery reservation without rotating or duplicating the event', async t => {
  const {rows, notices, failures, review} = fixtures(t);
  await recordApplication(env, {phone});
  failures.notice = true;
  await review('approve');
  const row = rows[0];
  const event = notices[0];
  row.lease_id = crypto.randomUUID();
  row.lease_expires_at = Date.now() - 10;
  row.notice_delivery = 'dispatching';
  failures.notice = false;
  await review('retry-notice');
  assert.equal(row.notice_delivery, 'queued');
  assert.deepEqual(notices[1], event);
});

test('recording a phone or receiving its signup webhook never grants network access', async t => {
  const {notices, rows} = fixtures(t);
  await submitPublicApplication(env, phone, 'd'.repeat(64));
  await recordApplication(env, {phone, klaviyoProfileId: 'private-signal'});
  assert.equal(notices.length, 0);
  assert.equal(rows[0].status, 'pending');
  assert.equal(await hasActiveMembership(env, 'user', phone), false);
  assert.equal(await redeemMembership(env, {userId: 'user', phone, invitationKey: 'a'.repeat(64)}), false);
});
