// Run after the Hydrogen build. Exercise the real session verifier with a local test issuer.
import assert from 'node:assert/strict';
import {createHash, generateKeyPairSync, sign} from 'node:crypto';
import {InMemoryCache} from '@shopify/hydrogen';

const site = 'https://collective-check.invalid';
const frontend = 'clerk.collective-check.invalid';
const issuer = `https://${frontend}`;
const userId = 'user_collective_check';
const email = 'reader@example.invalid';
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
const claim = 'b7b6ec83-81e2-4777-a50b-7ce317e290bf';
const recordKey = value => createHash('sha256').update(value).digest('hex');
const member = {id: recordKey(email), email, revision: 1, status: 'invited', invite_key: claim, invite_expires_at: new Date(Date.now() + 60_000).toISOString()};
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
    if (url.origin === 'https://api.clerk.com' && url.pathname === '/v1/users/' + userId) {
      return Response.json({object: 'user', id: userId, primary_email_address_id: 'test-email', public_metadata: {}, email_addresses: [
        {object: 'email_address', id: 'test-email', email_address: email, linked_to: [], verification: {status: verified ? 'verified' : 'unverified', strategy: 'email_code'}},
      ]});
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
      const isIdentity = body.variables.namespace === 'formal_preview_identities';
      assert.equal(body.variables.key, recordKey(isIdentity ? userId : email));
      const value = isIdentity ? (active ? {recordId: member.id, active} : null) : member;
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
  assert.equal((await visit('/network/work/conamore')).status, 302, 'A verified primary email is required');
  verified = true;
  active = false;
  assert.equal((await visit('/network/work/ghost-town')).status, 302, 'Revocation takes effect on an existing session');
  assert.match(work.headers.get('Cache-Control') || '', /no-store/);
  const received = await visit('/network/activate?claim=' + claim + '&__clerk_ticket=local-fixture', {});
  assert.equal(received.status, 302);
  assert.equal(received.headers.get('Location'), '/network/activate?__clerk_ticket=local-fixture');
  assert.match(received.headers.get('Set-Cookie') || '', /HttpOnly/i);
  assert.equal(received.headers.get('Referrer-Policy'), 'no-referrer');
  const complete = await visit('/network/activate', {authorization, cookie: received.headers.get('Set-Cookie').split(';')[0]});
  assert.equal(complete.headers.get('Location'), '/network/activate/complete');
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
  console.log('Collective sign-in checks passed: verified session, active roster, protected detail, staff separation and immediate revocation.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCaches;
}
