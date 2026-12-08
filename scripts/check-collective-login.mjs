// Run after the Hydrogen build. Exercise the real session verifier with a local test issuer.
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {InMemoryCache} from '@shopify/hydrogen';

const site = 'https://collective-check.invalid';
const frontend = 'clerk.collective-check.invalid';
const issuer = `https://${frontend}`;
const userId = 'user_collective_check';
const phone = '+12025550142';
let verifiedPhone = phone;
const {privateKey, publicKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const kid = 'collective-check';
const env = {
  SESSION_SECRET: 'collective-check-local-session',
  PUBLIC_STORE_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_API_TOKEN: 'offline',
  FORMAL_SITE_ORIGIN: site,
  PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from(frontend + '$').toString('base64url'),
  CLERK_SECRET_KEY: 'sk_test_local_only',
  FORMAL_SHOPIFY_SHOP: 'collective-check.myshopify.com',
  FORMAL_SHOPIFY_CLIENT_ID: 'test-app',
  FORMAL_SHOPIFY_CLIENT_SECRET: 'test-secret',
};
function token(extraClaims = {}) {
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const claims = {azp: site, sub: userId, sid: 'sess_collective_check', iss: issuer, iat: now, nbf: now - 1, exp: now + 60, ...extraClaims};
  const data = part({alg: 'RS256', typ: 'JWT', kid, cat: 'cl_B7d4PD111AAA'}) + '.' + part(claims);
  return data + '.' + sign('sha256', Buffer.from(data), privateKey).toString('base64url');
}
let active = false;
let verified = true;
const claim = 'ab'.repeat(32);
let accountsCreated = 0;
const recordKey = value => createHash('sha256').update(value).digest('hex');
const member = {id: recordKey(phone), phone, sms_consent_version: 'test-v1', sms_consented_at: new Date().toISOString(), revision: 1, status: 'invited', invite_digest: recordKey(claim), invite_expires_at: new Date(Date.now() + 60_000).toISOString()};
const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
try {
  globalThis.caches = {open: async () => new InMemoryCache()};
  globalThis.fetch = async (input, init) => {
    const url = new URL(input.url ?? input);
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/clients/handshake_payload') {
      return Response.json({directives: ['__session=' + token() + '; Path=/; Secure', '__client_uat=1; Path=/; Secure']});
    }
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/jwks') {
      return Response.json({keys: [{...publicKey.export({format: 'jwk'}), alg: 'RS256', use: 'sig', kid}]});
    }
    const clerkUser = {object: 'user', id: userId, primary_phone_number_id: 'test-phone', email_addresses: [], phone_numbers: [
      {object: 'phone_number', id: 'test-phone', phone_number: verifiedPhone, linked_to: [], verification: {status: verified ? 'verified' : 'reserved', strategy: 'phone_code'}},
    ]};
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/users/' + userId) return Response.json(clerkUser);
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/users/count') {
      assert.equal(url.searchParams.get('phone_number'), phone);
      return Response.json({object: 'total_count', total_count: accountsCreated});
    }
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/users') {
      if ((init?.method ?? input.method) === 'POST') {
        const payload = JSON.parse(init?.body ?? await input.text());
        assert.deepEqual(payload.phone_number, [phone]);
        assert.deepEqual(payload.phone_number_identification_status, ['reserved']);
        assert.equal(payload.skip_password_requirement, true);
        assert.equal(payload.password, undefined);
        assert.equal(payload.email_address, undefined);
        accountsCreated++;
        return Response.json(clerkUser);
      }
      return Response.json(accountsCreated ? [clerkUser] : []);
    }
    if (url.hostname === env.FORMAL_SHOPIFY_SHOP && url.pathname === '/admin/oauth/access_token') {
      return Response.json({access_token: 'test', expires_in: 86399});
    }
    if (url.hostname === env.FORMAL_SHOPIFY_SHOP && url.pathname.endsWith('/graphql.json')) {
      const body = JSON.parse(init?.body);
      if (body.query.includes('mutation WriteCollectiveFields')) {
        const [record, identity] = body.variables.metafields;
        assert.equal(JSON.parse(record.value).clerk_user_id, userId);
        assert.equal(JSON.parse(record.value).status, 'active');
        assert.equal(JSON.parse(identity.value).recordId, member.id);
        active = JSON.parse(identity.value).active;
        return Response.json({data: {metafieldsSet: {userErrors: []}}});
      }
      assert.match(body.query, /query CollectiveField\b/);
      const {namespace, key} = body.variables;
      let value;
      if (namespace.endsWith('_sms_identities')) {
        assert.equal(key, recordKey(userId));
        value = active ? {recordId: member.id, active} : null;
      } else if (namespace.endsWith('_sms_members')) {
        value = key === member.id ? member : null;
      } else {
        assert.ok(namespace.endsWith('_sms_claims'));
        value = key === claim.slice(0, 32) ? {recordId: member.id} : null;
      }
      const metafield = value ? {value: JSON.stringify(value), compareDigest: 'test'} : null;
      return Response.json({data: {currentAppInstallation: {id: 'gid://shopify/AppInstallation/1', metafield}}});
    }
    throw new Error('Unexpected request in offline session check: ' + url.origin + url.pathname);
  };
  const {default: worker} = await import('../dist/server/index.js');
  const authorization = 'Bearer ' + token();
  async function visit(path, headers = {authorization}) {
    return worker.fetch(new Request(site + path, {headers: {'user-agent': 'Googlebot', ...headers}}), env, {waitUntil() {}});
  }
  assert.equal((await visit('/network/work/ghost-town')).status, 302);
  active = true;
  const handshake = await visit('/network/work/ghost-town?__clerk_handshake_nonce=local-test', {});
  assert.equal(handshake.status, 303, 'Clerk handshake completes with a clean redirect');
  assert.equal(handshake.headers.get('Location'), site + '/network/work/ghost-town');
  const cookies = handshake.headers.getSetCookie().map(value => value.split(';')[0]);
  assert.deepEqual(cookies.map(value => value.split('=')[0]), ['__session', '__client_uat']);
  assert.equal((await visit('/network/work/ghost-town', {cookie: cookies.join('; ')})).status, 200);
  const wrongOrigin = 'Bearer ' + token({azp: 'https://unrelated.invalid'});
  assert.equal((await visit('/network/work/ghost-town', {authorization: wrongOrigin})).status, 302, 'A different origin cannot open a protected work');
  const work = await visit('/network/work/ghost-town');
  assert.equal(work.status, 200, 'A verified active member can open a protected work');
  assert.match(await work.text(), /work-title/);
  const notStaff = await visit('/admin/collective');
  assert.equal(notStaff.status, 403, 'A collective member is not automatically staff');
  verified = false;
  assert.equal((await visit('/network/work/conamore')).status, 302, 'A verified primary phone is required');
  verified = true;
  verifiedPhone = '+12025550143';
  assert.equal((await visit('/network/work/ghost-town')).status, 302, 'A verified replacement phone does not match the approval');
  verifiedPhone = phone;
  active = false;
  assert.equal((await visit('/network/work/ghost-town')).status, 302, 'Revocation takes effect on an existing session');
  assert.match(work.headers.get('Cache-Control') || '', /no-store/);
  assert.equal((await visit('/network/activate', {})).status, 403, 'A generic URL cannot show account setup');
  const received = await visit('/network/activate?claim=' + claim, {});
  assert.equal(received.status, 302);
  assert.equal(received.headers.get('Location'), '/network/activate');
  assert.match(received.headers.get('Set-Cookie') || '', /HttpOnly/i);
  assert.equal(received.headers.get('Referrer-Policy'), 'no-referrer');
  const invitationCookie = received.headers.get('Set-Cookie').split(';')[0];
  const replacement = await visit('/network/activate?claim=' + claim.slice(0, 32) + 'cd'.repeat(16), {});
  const replacementCookie = replacement.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await visit('/network/activate', {cookie: replacementCookie})).status, 403, 'A stale or incorrect rotating secret cannot start setup');
  const invitation = await visit('/network/activate', {cookie: invitationCookie});
  assert.equal(invitation.status, 200);
  const html = await invitation.text();
  assert.match(html, /verify your phone/);
  assert.ok(!html.includes(phone), 'The roster phone is never disclosed by opening the link');
  async function preparePhone(number) {
    return worker.fetch(new Request(site + '/network/activate', {method: 'POST', headers: {origin: site, cookie: invitationCookie}, body: new URLSearchParams({phone: number})}), env, {waitUntil() {}});
  }
  assert.equal((await preparePhone('+12025550143')).status, 403);
  assert.equal(accountsCreated, 0, 'A different phone cannot provision an account');
  assert.equal((await preparePhone(phone)).status, 200);
  assert.equal((await preparePhone(phone)).status, 200);
  assert.equal(accountsCreated, 1, 'An existing invited phone is reused');
  verified = false;
  const needsCode = await visit('/network/activate', {authorization, cookie: invitationCookie});
  assert.equal(needsCode.status, 200);
  assert.match(await needsCode.text(), /text me a code/, 'An invited reserved phone can verify through SMS');
  verified = true;
  const complete = await visit('/network/activate', {authorization, cookie: invitationCookie});
  assert.equal(complete.headers.get('Location'), '/network/activate/complete');
  verifiedPhone = '+12025550143';
  const wrongUser = await worker.fetch(new Request(site + '/network/activate/complete', {
    method: 'POST', headers: {authorization, origin: site, cookie: invitationCookie},
  }), env, {waitUntil() {}});
  assert.ok(wrongUser.status === 403 || new URL(wrongUser.headers.get('location') ?? '/', site).pathname === '/network/activate');
  assert.equal(active, false, 'A copied link cannot activate a different verified number');
  verifiedPhone = phone;
  const wrongSite = await worker.fetch(new Request(site + '/network/activate/complete', {
    method: 'POST', headers: {authorization, origin: 'https://unrelated.invalid'},
  }), env, {waitUntil() {}});
  assert.equal(wrongSite.status, 403, 'The activation form requires the same origin');
  const accepted = await worker.fetch(new Request(site + '/network/activate/complete', {
    method: 'POST', headers: {authorization, origin: site, cookie: received.headers.get('Set-Cookie').split(';')[0]},
  }), env, {waitUntil() {}});
  assert.equal(accepted.status, 303, 'A verified, invited applicant can activate the matching roster entry');
  assert.equal(accepted.headers.get('Location'), '/network');
  assert.match(accepted.headers.get('Set-Cookie') || '', /HttpOnly/i);
  assert.equal((await visit('/network/work/ghost-town')).status, 200);
  console.log('SMS collective sign-in checks passed: phone-only account reservation, matching verified phone, invitation activation, protected detail, staff separation and immediate revocation.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCaches;
}
