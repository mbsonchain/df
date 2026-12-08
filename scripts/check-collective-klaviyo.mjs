// All cases use in-memory fixtures, including outgoing events.
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

async function moduleUnderTest(entryPoint, previewBuild = false) {
  const result = await build({entryPoints: [entryPoint], bundle: true, format: 'esm', platform: 'node', write: false,
    define: {'import.meta.env': JSON.stringify({VITE_FORMAL_PREVIEW: String(previewBuild)})}});
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`);
}
const {receiveKlaviyoApplication} = await moduleUnderTest('app/lib/collective-klaviyo-intake.server.ts');

const {normalizeCollectivePhone, collectiveSmsConsentVersion, smsSendingCountries, supportsCollectiveSms} =
  await moduleUnderTest('app/lib/collective-phone.ts');
const italianPhone = '+393491234567';
const env = {KLAVIYO_APPLICATION_WEBHOOK_SECRET: 'test-secret-only-for-offline-tests-123'};
const headers = {Authorization: `Bearer ${env.KLAVIYO_APPLICATION_WEBHOOK_SECRET}`, 'Content-Type': 'application/json'};
const application = {form: 'T9ERha', profileId: '0123456789ABCDEFGHIJKMNOPQ',
  phone: ' +39 (349) 123-4567 ', consentVersion: collectiveSmsConsentVersion};
const endpoint = 'https://store.example/api/collective/application';
const post = (body, overrides = {}) => new Request(endpoint, {method: 'POST', headers, body, ...overrides});

test('phone normalization requires an international number with a valid numbering plan', () => {
  assert.equal(normalizeCollectivePhone(application.phone), italianPhone);
  for (const bad of [null, 123, '2025550199', '+00 2025550199', '+1 3', '+12025550199 ext. 1', 'user@example.org', '+99999999999']) {
    assert.equal(normalizeCollectivePhone(bad), null);
  }
});

test('market eligibility uses the phone country, including separate +1 destinations', () => {
  assert.deepEqual(smsSendingCountries({}), ['GB', 'FR', 'DE', 'DK', 'IT']);
  assert.deepEqual(smsSendingCountries({FORMAL_SMS_SENDING_COUNTRIES: ''}), []);
  const countries = smsSendingCountries({FORMAL_SMS_SENDING_COUNTRIES: 'us, CA,INVALID'});
  assert.deepEqual(countries, ['US', 'CA']);
  assert.equal(supportsCollectiveSms('+1 202 555-0100', countries), true);
  assert.equal(supportsCollectiveSms('+1 416 555-0100', countries), true);
  assert.equal(supportsCollectiveSms('+1 246 230 1234', countries), false);
  assert.equal(supportsCollectiveSms(italianPhone, countries), false);
});

// An inbound role or status cannot grant membership.
test('an authenticated completed form records only a normalized phone and provider ID', async () => {
  const writes = [];
  const request = post(JSON.stringify({...application, status: 'active', email: 'unused@example.org'}));
  const reply = await receiveKlaviyoApplication(request, env, async (_, applicant) => {writes.push(applicant);});
  assert.equal(reply.status, 204);
  assert.deepEqual(writes, [{phone: italianPhone, klaviyoProfileId: application.profileId}]);
  assert.match(reply.headers.get('Cache-Control'), /no-store/);
});

test('webhook rejects missing consent, missing phone, unrelated forms and unauthenticated writes', async () => {
  const cases = [
    [new Request(endpoint), env, 405],
    [post('{}'), {}, 503],
    [post('{}', {headers: {'Content-Type': 'application/json'}}), env, 401],
    [post('{}', {headers: {...headers, Authorization: 'Bearer invalid'}}), env, 401],
    [post('{}', {headers: {...headers, 'Content-Type': 'text/plain'}}), env, 415],
    [post('x'.repeat(8193)), env, 413],
    [post('invalid json'), env, 400],
    [post(JSON.stringify({...application, form: 'OTHER'})), env, 422],
    [post(JSON.stringify({...application, consentVersion: null})), env, 422],
    [post(JSON.stringify({...application, phone: null, email: 'member@example.org'})), env, 422],
    [post(JSON.stringify({...application, profileId: null})), env, 422],
  ];
  let writes = 0;
  for (const [request, config, status] of cases) {
    assert.equal((await receiveKlaviyoApplication(request, config, async () => {writes++;})).status, status);
  }
  assert.equal(writes, 0);
});

test('webhook returns retryable failure when storage is unavailable', async () => {
  const request = post(JSON.stringify(application));
  assert.equal((await receiveKlaviyoApplication(request, env, async () => {throw Error('offline');})).status, 503);
});

const liveOrigin = 'https://desertformal.com';
const previewOrigin = 'https://example.myshopify.dev';
const {requestCollectiveSms} = await moduleUnderTest('app/lib/collective-sms.ts');
test('subscription sets only transactional consent unless promotional messages were explicitly requested', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {requests.push({url, init}); return new Response(null, {status: 202});});
  for (const promotional of [false, true]) {
    await requestCollectiveSms(application.phone, promotional, 'S2VUPr', liveOrigin);
    const {url, init} = requests.at(-1);
    assert.match(url, /\/client\/subscriptions\?company_id=R97gaz$/);
    const data = JSON.parse(init.body).data;
    assert.deepEqual(data.relationships.list.data, {type: 'list', id: 'S2VUPr'});
    assert.deepEqual(data.attributes.profile.data.attributes, {
      phone_number: italianPhone, subscriptions: {sms: {
        transactional: {consent: 'SUBSCRIBED'}, ...(promotional ? {marketing: {consent: 'SUBSCRIBED'}} : {}),
      }},
    });
    assert.equal(init.headers.Authorization, undefined);
  }
  await assert.rejects(() => requestCollectiveSms('member@example.org', false, 'S2VUPr', liveOrigin));
  assert.equal(requests.length, 2);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, {status: 422}));
  await assert.rejects(() => requestCollectiveSms(application.phone, false, 'S2VUPr', liveOrigin));
});

const {applyForCollective, applicationConfig} = await moduleUnderTest('app/lib/collective-apply.server.ts');
const appEnv = {
  FORMAL_SHOPIFY_SHOP: 'example.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID: 'test-client-id', FORMAL_SHOPIFY_CLIENT_SECRET: 'test-client-secret',
  SESSION_SECRET: 'offline-application-session',
};
const submission = {phone: application.phone, applicationSmsConsent: true, consentVersion: collectiveSmsConsentVersion};
function applicationRequest(data, overrideHeaders = {}) {
  return new Request(`${previewOrigin}/api/collective/apply`, {method: 'POST', headers: {
    Origin: previewOrigin, 'Content-Type': 'application/json', 'oxygen-buyer-ip': '192.0.2.1', ...overrideHeaders,
  }, body: JSON.stringify(data)});
}
test('native intake records only the pending phone even if local SMS delivery is unavailable', async () => {
  let writes = [];
  const settings = {...appEnv, FORMAL_SMS_SENDING_COUNTRIES: ''};
  const reply = await applyForCollective(applicationRequest({...submission, status: 'active', email: 'unused@example.org'}), settings,
    async (...args) => {writes.push(args); return true;});
  assert.equal(reply.status, 204);
  assert.equal(writes.length, 1);
  assert.equal(writes[0][1], italianPhone);
  assert.match(writes[0][2], /^[a-f0-9]{64}$/);
  assert.equal(applicationConfig(settings, previewOrigin).applicationReady, true);
  assert.equal(applicationConfig({}, previewOrigin).applicationReady, false);
});
test('native intake requires explicit current permission, an international phone, same-origin and storage', async () => {
  const record = async () => {assert.fail('Unexpected write');};
  for (const [req,settings,status] of [
    [applicationRequest(submission), {}, 503],
    [applicationRequest(submission, {Origin:'https://elsewhere.example'}), appEnv, 403],
    [applicationRequest({...submission, phone:'123'}), appEnv, 422],
    [applicationRequest({...submission, phone:null, email:'member@example.org'}), appEnv, 422],
    [applicationRequest({...submission, applicationSmsConsent:false}), appEnv, 422],
    [applicationRequest({...submission, consentVersion:'old'}), appEnv, 422],
    [applicationRequest({phone:'x'.repeat(9000)}), appEnv, 413],
  ]) assert.equal((await applyForCollective(req, settings, record)).status, status);
  assert.equal((await applyForCollective(applicationRequest(submission), appEnv, async () => false)).status, 429);
  assert.equal((await applyForCollective(applicationRequest(submission), appEnv, async () => {throw Error('offline');})).status, 503);
});

test('canonical production receives the verified default or a valid production override', () => {
  for (const host of [liveOrigin, 'https://www.desertformal.com']) {
    assert.equal(applicationConfig(appEnv, host).smsListId, 'S2VUPr');
    assert.equal(applicationConfig({...appEnv, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'BAD!'}, host).smsListId, 'S2VUPr');
    assert.equal(applicationConfig({...appEnv, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'LIVE02', PUBLIC_KLAVIYO_TEST_LIST_ID: 'TEST01'}, host).smsListId, 'LIVE02');
  }
});

test('preview SMS requires a distinct explicit test list even on the same account', () => {
  const previewSettings = {...appEnv, FORMAL_SITE_ORIGIN: liveOrigin, PUBLIC_KLAVIYO_APPLICATION_LIST_ID: 'LIVE02'};
  for (const url of [previewOrigin, 'http://desertformal.com', 'https://desertformal.com.example.org', 'http://localhost:3000']) {
    for (const testList of [undefined, 'BAD!', 'S2VUPr', 's2vupr', 'LIVE02', 'live02', 'TEST01']) {
      const config = applicationConfig({...previewSettings, PUBLIC_KLAVIYO_TEST_LIST_ID: testList}, url);
      assert.equal(config.smsListId, testList === 'TEST01' ? 'TEST01' : null);
    }
  }
  assert.equal(applicationConfig({...appEnv, FORMAL_SITE_ORIGIN: previewOrigin}, liveOrigin).smsListId, null);
});

test('preview builds never select the live list even on the production hostname', async () => {
  const {applicationConfig: previewConfig} = await moduleUnderTest('app/lib/collective-apply.server.ts', true);
  assert.deepEqual(previewConfig(appEnv, liveOrigin), {applicationReady: true, smsListId: null, smsCountries: ['GB', 'FR', 'DE', 'DK', 'IT']});
  assert.equal(previewConfig({...appEnv, PUBLIC_KLAVIYO_TEST_LIST_ID: 'TEST01'}, liveOrigin).smsListId, 'TEST01');
});

test('browser rejects a stale production list before any preview request leaves the page', async t => {
  const fetchCalls = [];
  t.mock.method(globalThis, 'fetch', async (...args) => {fetchCalls.push(args); return new Response(null, {status: 202});});
  const {requestCollectiveSms: previewSms} = await moduleUnderTest('app/lib/collective-sms.ts', true);
  for (const [send, origin] of [[requestCollectiveSms, previewOrigin], [previewSms, liveOrigin]]) {
    await assert.rejects(() => send(italianPhone, false, 'S2VUPr', origin));
  }
  assert.equal(fetchCalls.length, 0);
  await previewSms(italianPhone, false, 'TEST01', previewOrigin);
  assert.equal(JSON.parse(fetchCalls[0][1].body).data.relationships.list.data.id, 'TEST01');
});
