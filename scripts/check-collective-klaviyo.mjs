// All cases use in-memory fixtures, including outgoing events.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

async function moduleUnderTest(entryPoint, previewBuild = false) {
  const result = await build({entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false,
    define: {'import.meta.env': JSON.stringify({VITE_FORMAL_PREVIEW: String(previewBuild)})}});
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`);
}
const {receiveKlaviyoApplication, publishKlaviyoDecision} = await moduleUnderTest('app/lib/collective-klaviyo.server.ts');

const env = {KLAVIYO_APPLICATION_WEBHOOK_SECRET: 'test-secret-only-for-offline-tests-123'};
const headers = {Authorization: `Bearer ${env.KLAVIYO_APPLICATION_WEBHOOK_SECRET}`, 'Content-Type': 'application/json'};
const application = {form: 'T9ERha', profileId: '0123456789ABCDEFGHIJKMNOPQ', email: 'Member@Example.org'};
const endpoint = 'https://store.example/api/collective/application';
const post = (body, overrides = {}) => new Request(endpoint, {method: 'POST', headers, body, ...overrides});

// The only mutation available here is recording an application; an inbound status is ignored.
test('authenticated completed application records a normalized applicant', async () => {
  const writes = [];
  const request = post(JSON.stringify({...application, status: 'active', phone: '+12125550123'}));
  const reply = await receiveKlaviyoApplication(request, env, async (_, applicant) => {writes.push(applicant);});
  assert.equal(reply.status, 204);
  assert.deepEqual(writes, [{email: 'member@example.org', klaviyoProfileId: application.profileId}]);
  assert.match(reply.headers.get('Cache-Control'), /no-store/);
});

test('applications cannot be injected from a browser or another form', async () => {
  const cases = [
    [new Request(endpoint), env, 405],
    [post('{}'), {}, 503],
    [post('{}', {headers: {'Content-Type': 'application/json'}}), env, 401],
    [post('{}', {headers: {...headers, Authorization: 'Bearer invalid'}}), env, 401],
    [post('{}', {headers: {...headers, 'Content-Type': 'text/plain'}}), env, 415],
    [post('x'.repeat(8193)), env, 413],
    [post('invalid json'), env, 400],
    [post(JSON.stringify({...application, form: 'OTHER'})), env, 422],
    [post(JSON.stringify({...application, email: ''})), env, 422],
    [post(JSON.stringify({...application, profileId: null})), env, 422],
  ];
  let writes = 0;
  for (const [request, config, status] of cases) {
    assert.equal((await receiveKlaviyoApplication(request, config, async () => {writes++;})).status, status);
  }
  assert.equal(writes, 0);
});

test('delivery is retryable when the roster is down', async () => {
  const request = post(JSON.stringify(application));
  const reply = await receiveKlaviyoApplication(request, env, async () => {throw new Error('test outage');});
  assert.equal(reply.status, 503);
});

test('decision notices are deduplicated and omit credentials and consent claims', async t => {
  const input = {email: 'member@example.org', decision: 'approved', changeId: '8a935d37-2b7c-4cfe-9d79-e1b06456d63b'};
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push({url, init});
    return new Response(null, {status: 202});
  });
  assert.equal(await publishKlaviyoDecision({}, input), 'not-configured');
  assert.equal(requests.length, 0);
  for (let i = 0; i < 2; i++) assert.equal(await publishKlaviyoDecision({KLAVIYO_PRIVATE_API_KEY: 'test-key'}, input), 'queued');
  for (const {url, init} of requests) {
    assert.equal(url, 'https://a.klaviyo.com/api/events');
    const event = JSON.parse(init.body).data.attributes;
    assert.equal(event.unique_id, input.changeId);
    assert.deepEqual(event.properties, {decision: 'approved'});
    assert.deepEqual(event.profile.data.attributes, {email: input.email});
  }
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, {status: 429}));
  await assert.rejects(() => publishKlaviyoDecision({KLAVIYO_PRIVATE_API_KEY: 'test-key'}, input));
});

const liveOrigin = 'https://desertformal.com';
const previewOrigin = 'https://example.myshopify.dev';
const {requestCollectiveSms} = await moduleUnderTest('app/lib/collective-sms.ts');
test('email and phone share a profile and opt in only to SMS marketing', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {requests.push({url, init}); return new Response(null, {status: 202});});
  await requestCollectiveSms('member@example.org', '+12125550123', 'S2VUPr', liveOrigin);
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/client\/subscriptions\?company_id=R97gaz$/);
  const data = JSON.parse(requests[0].init.body).data;
  assert.deepEqual(data.relationships.list.data, {type: 'list', id: 'S2VUPr'});
  assert.deepEqual(data.attributes.profile.data.attributes, {
    email: 'member@example.org', phone_number: '+12125550123', subscriptions: {sms: {marketing: {consent: 'SUBSCRIBED'}}},
  });
  assert.equal(requests[0].init.headers.Authorization, undefined);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, {status: 422}));
  await assert.rejects(() => requestCollectiveSms('member@example.org', '+12125550123', 'S2VUPr', liveOrigin));
});

const {applyForCollective, applicationConfig} = await moduleUnderTest('app/lib/collective-apply.server.ts');
const storefront = 'https://store.example';
const appEnv = {
  FORMAL_SHOPIFY_SHOP: 'example.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID: 'test-client-id', FORMAL_SHOPIFY_CLIENT_SECRET: 'test-client-secret',
  SESSION_SECRET: 'offline-application-session',
};
function applicationRequest(data, overrideHeaders = {}) {
  return new Request(`${storefront}/api/collective/apply`, {method: 'POST', headers: {
    Origin: storefront, 'Content-Type': 'application/json', 'oxygen-buyer-ip': '192.0.2.1', ...overrideHeaders,
  }, body: JSON.stringify(data)});
}
test('native intake records only the pending email, independently of phone and SMS', async () => {
  const writes = [];
  const record = async (...args) => {writes.push(args); return true;};
  const reply = await applyForCollective(applicationRequest({email: ' Member@Example.org ', phone: '+12125550123', status: 'active'}), appEnv, record);
  assert.equal(reply.status, 204);
  assert.equal(writes.length, 1);
  const [,email,visitor] = writes[0];
  assert.equal(email, 'member@example.org');
  assert.match(visitor, /^[a-f0-9]{64}$/);
  assert.equal(applicationConfig(appEnv, storefront).applicationReady, true);
  assert.equal(applicationConfig({}, storefront).applicationReady, false);
});
test('native intake rejects missing configuration and invalid/cross-site requests before storage', async () => {
  const record = async () => {assert.fail('Unexpected write');};
  for (const [req,settings,status] of [
    [applicationRequest({email:'member@example.org'}), {}, 503],
    [applicationRequest({email:'member@example.org'}, {Origin:'https://elsewhere.example'}), appEnv, 403],
    [applicationRequest({email:'123'}), appEnv, 422],
    [applicationRequest({email:'x'.repeat(9000)}), appEnv, 413],
  ]) assert.equal((await applyForCollective(req, settings, record)).status, status);
  assert.equal((await applyForCollective(applicationRequest({email:'member@example.org'}), appEnv, async () => false)).status, 429);
  assert.equal((await applyForCollective(applicationRequest({email:'member@example.org'}), appEnv, async () => {throw Error('offline');})).status, 503);
});

test('canonical production receives the verified default or a valid production override', () => {
  for (const host of [liveOrigin, 'https://www.desertformal.com']) {
    assert.equal(applicationConfig(appEnv, host).smsListId, 'S2VUPr');
    assert.equal(applicationConfig(appEnv, host).allowLegacySms, true);
    assert.equal(applicationConfig({...appEnv, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'BAD!'}, host).smsListId, 'S2VUPr');
    assert.equal(applicationConfig({...appEnv, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'LIVE02', PUBLIC_KLAVIYO_TEST_LIST_ID: 'TEST01'}, host).smsListId, 'LIVE02');
  }
});

test('preview SMS requires a distinct explicit test list and disables the live embed', () => {
  const previewSettings = {...appEnv, FORMAL_SITE_ORIGIN: liveOrigin, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'LIVE02'};
  for (const url of [previewOrigin, 'http://desertformal.com', 'https://desertformal.com.example.org', 'http://localhost:3000']) {
    for (const testList of [undefined, 'BAD!', 'S2VUPr', 's2vupr', 'LIVE02', 'live02', 'TEST01']) {
      const config = applicationConfig({...previewSettings, PUBLIC_KLAVIYO_TEST_LIST_ID: testList}, url);
      assert.equal(config.smsListId, testList === 'TEST01' ? 'TEST01' : null);
      assert.equal(config.allowLegacySms, false);
    }
  }
  assert.equal(applicationConfig({...appEnv, FORMAL_SITE_ORIGIN: previewOrigin}, liveOrigin).smsListId, null);
});

test('preview builds never select the live list even on the production hostname', async () => {
  const {applicationConfig: previewConfig} = await moduleUnderTest('app/lib/collective-apply.server.ts', true);
  assert.deepEqual(previewConfig(appEnv, liveOrigin), {applicationReady: true, smsListId: null, allowLegacySms: false});
  assert.equal(previewConfig({...appEnv, PUBLIC_KLAVIYO_TEST_LIST_ID: 'TEST01'}, liveOrigin).smsListId, 'TEST01');
});

test('browser rejects a stale production list before any preview request leaves the page', async t => {
  const fetchCalls = [];
  t.mock.method(globalThis, 'fetch', async (...args) => {fetchCalls.push(args); return new Response(null, {status: 202});});
  const {requestCollectiveSms: previewSms} = await moduleUnderTest('app/lib/collective-sms.ts', true);
  for (const [send, origin] of [[requestCollectiveSms, previewOrigin], [previewSms, liveOrigin]]) {
    await assert.rejects(() => send('member@example.org', '+12125550123', 'S2VUPr', origin));
  }
  assert.equal(fetchCalls.length, 0);
  await previewSms('member@example.org', '+12125550123', 'TEST01', previewOrigin);
  assert.equal(JSON.parse(fetchCalls[0][1].body).data.relationships.list.data.id, 'TEST01');
});
