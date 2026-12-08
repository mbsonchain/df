// Exercise the real Oxygen service functions with in-memory provider responses only.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

const source = await build({entryPoints: ['app/lib/collective-roster.server.ts'], bundle: true, format: 'esm', platform: 'node', write: false});
const {recordApplication, submitPublicApplication, listApplications, reviewApplication, redeemMembership, hasActiveMembership, ReviewConflict} = await import(`data:text/javascript;base64,${Buffer.from(source.outputFiles[0].contents).toString('base64')}`);
const env = {FORMAL_SHOPIFY_SHOP: 'formal-test.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID: 'test-app', FORMAL_SHOPIFY_CLIENT_SECRET: 'test-secret', CLERK_SECRET_KEY: 'test', FORMAL_SITE_ORIGIN: 'https://formal.example', KLAVIYO_PRIVATE_API_KEY: 'test'};
const staffId = 'user_operator';
const email = 'applicant@example.test';

function fixtures(t) {
  const rows = [];
  const invitations = [];
  const notices = [];
  const failures = {mail: false, notice: false};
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
    if (url.hostname === 'api.clerk.com') {
      if (url.pathname.endsWith('/revoke')) return Response.json({status: 'revoked'});
      assert.equal(url.pathname, '/v1/invitations');
      if (failures.mail) return new Response(null, {status: 503});
      invitations.push(body);
      return Response.json({id: `inv_${invitations.length}`});
    }
    if (url.hostname === 'a.klaviyo.com') {
      if (failures.notice) return new Response(null, {status: 503});
      notices.push(body.data.attributes);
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
  return {rows, invitations, notices, failures, review(action, revision = rows[0].revision) {return reviewApplication(env, {id: rows[0].id, revision, action, staffId});}};
}

test('application, approval, activation and immediate revocation', async t => {
  const {rows, invitations, notices, review} = fixtures(t);
  await recordApplication(env, {email: email.toUpperCase()});
  await recordApplication(env, {email, klaviyoProfileId: 'original-form-profile'});
  const member = rows[0];
  assert.equal(rows.length, 1);
  assert.equal(member.klaviyo_profile_id, 'original-form-profile');
  assert.equal(member.status, 'pending');
  await review('hold');
  assert.equal(member.status, 'pending');
  const revision = member.revision;
  await review('approve');
  await assert.rejects(() => review('approve', revision), ReviewConflict);
  assert.equal(invitations.length, 1);
  assert.equal(member.invitation_delivery, 'sent');
  assert.equal(member.status, 'invited');
  assert.equal(notices.length, 1);
  assert.equal(notices[0].properties.decision, 'approved');
  assert.equal(invitations[0].public_metadata.formalInvitationKey, member.invite_key);
  assert.equal(new URL(invitations[0].redirect_url).searchParams.get('claim'), member.invite_key);
  assert.equal(await hasActiveMembership(env, 'user_a'), false);
  const identity = {userId: 'user_a', email, invitationKey: member.invite_key};
  assert.equal(await redeemMembership(env, {...identity, email: 'different@example.test'}), false);
  assert.equal(await redeemMembership(env, {...identity, invitationKey: crypto.randomUUID()}), false);
  assert.equal(await redeemMembership(env, identity), true);
  assert.equal(await redeemMembership(env, identity), true);
  assert.equal(await hasActiveMembership(env, 'user_a'), true);
  await review('revoke');
  assert.equal(await redeemMembership(env, identity), false);
  assert.equal(await hasActiveMembership(env, 'user_a'), false);
  await recordApplication(env, {email});
  assert.equal(member.status, 'revoked');
});

test('decline and retry an optional decision notice without reopening the application', async t => {
  const {rows, invitations, notices, failures, review} = fixtures(t);
  await recordApplication(env, {email});
  failures.notice = true;
  await review('decline');
  assert.equal(rows[0].status, 'declined');
  assert.equal(rows[0].notice_delivery, 'pending');
  const eventId = rows[0].notice_id;
  failures.notice = false;
  await review('retry-notice');
  assert.equal(notices[0].unique_id, eventId);
  assert.equal(notices[0].properties.decision, 'declined');
  assert.equal(invitations.length, 0);
  await recordApplication(env, {email});
  assert.equal(rows[0].status, 'declined');
});

test('replace a failed or expired invite while preserving approval and rejecting stale activation', async t => {
  const {rows, invitations, notices, failures, review} = fixtures(t);
  await recordApplication(env, {email});
  failures.mail = true;
  await review('approve');
  const member = rows[0];
  assert.equal(member.invitation_delivery, 'failed');
  assert.equal(notices.length, 0);
  const firstKey = member.invite_key;
  failures.mail = false;
  await review('resend');
  const identity = {userId: 'user_a', email, invitationKey: firstKey};
  assert.equal(await redeemMembership(env, identity), false);
  member.invite_expires_at = '2020-01-01T00:00:00Z';
  assert.equal(await redeemMembership(env, {...identity, invitationKey: member.invite_key}), false);
  await review('resend');
  assert.equal(invitations.length, 2);
  assert.equal(notices.length, 1);
  assert.equal(await redeemMembership(env, {...identity, invitationKey: member.invite_key}), true);
});


test('public intake debits a bounded visitor counter and preserves a single pending application on retry', async t => {
  const {rows} = fixtures(t);
  const visitor = 'a'.repeat(64);
  for (let n = 0; n < 6; n++) assert.equal(await submitPublicApplication(env, email.toUpperCase(), visitor), true);
  assert.equal(await submitPublicApplication(env, 'another@example.test', visitor), false);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].status, 'pending');
  assert.equal(rows[0].email, email);
  assert.equal(await submitPublicApplication(env, 'another@example.test', 'b'.repeat(64)), true);
});

test('review pagination exposes only staff view fields, preserves cursor ordering, and excludes invite keys', async t => {
  fixtures(t);
  for (let index = 0; index < 31; index++) await recordApplication(env, {email: `u${index}@example.test`});
  const first = await listApplications(env, 'pending', null);
  assert.equal(first.rows.length, 25);
  assert.equal(first.rows[0].email, 'u30@example.test');
  assert.ok(!Object.hasOwn(first.rows[0], 'invite_key'));
  const last = await listApplications(env, 'pending', first.next);
  assert.equal(last.rows.length, 6);
  assert.equal(last.next, null);
});

test('concurrent approvals generate only one current invitation', async t => {
  const {rows, invitations, review} = fixtures(t);
  await recordApplication(env, {email});
  const revision = rows[0].revision;
  const tasks = await Promise.allSettled([review('approve', revision), review('approve', revision)]);
  assert.equal(invitations.length, 1);
  assert.deepEqual(tasks.map(task => task.status).sort(), ['fulfilled', 'rejected']);
});
