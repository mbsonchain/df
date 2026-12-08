import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

async function decisionPublisher(preview) {
  const result = await build({entryPoints: ['app/lib/collective-klaviyo.server.ts'], bundle: true, format: 'esm', platform: 'node', write: false,
    define: {'import.meta.env': JSON.stringify({VITE_FORMAL_PREVIEW: String(preview)})}});
  return (await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`)).publishKlaviyoDecision;
}

const production = await decisionPublisher(false);
const preview = await decisionPublisher(true);
const env = {FORMAL_SITE_ORIGIN: 'https://desertformal.com', KLAVIYO_PRIVATE_API_KEY: 'test-primary'};
const phone = '+447700123123';
const common = {phone, changeId: '4bf8b314-11ea-42e5-b0a2-18f39faa7fdf', occurredAt: '2026-12-08T11:00:00Z'};

test('SMS event identifies only the phone; approval includes the activation URL and declines omit it', async t => {
  const events = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://a.klaviyo.com/api/events');
    assert.equal(init.headers.Authorization, 'Klaviyo-API-Key test-primary');
    const event = JSON.parse(init.body).data.attributes;
    assert.equal(event.metric.data.attributes.name, 'FORMAL collective SMS application reviewed');
    assert.deepEqual(event.profile.data.attributes, {phone_number: phone});
    assert.equal(event.unique_id, common.changeId);
    assert.equal(event.time, common.occurredAt);
    events.push(event.properties);
    return new Response(null, {status: 202});
  });
  const activationUrl = 'https://desertformal.com/network/activate?claim=' + 'a'.repeat(64);
  assert.equal(await production(env, {...common, decision: 'approved', activationUrl}), 'queued');
  assert.equal(await production(env, {...common, decision: 'declined'}), 'queued');
  assert.deepEqual(events, [{decision: 'approved', activation_url: activationUrl}, {decision: 'declined'}]);
  globalThis.fetch.mock.mockImplementation(async () => new Response(null, {status: 429}));
  await assert.rejects(() => production(env, {...common, decision: 'declined'}));
});

test('preview never uses the production key or production metric; unavailable sender countries do not dispatch', async t => {
  const requests = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push(init);
    return new Response(null, {status: 202});
  });
  const event = {...common, decision: 'declined'};
  assert.equal(await preview(env, event), 'not-configured');
  assert.equal(await production({...env, FORMAL_SMS_SENDING_COUNTRIES: 'DE'}, event), 'not-configured');
  assert.equal(requests.length, 0);
  assert.equal(await preview({...env, KLAVIYO_TEST_PRIVATE_API_KEY: 'test-isolated'}, event), 'queued');
  assert.equal(requests[0].headers.Authorization, 'Klaviyo-API-Key test-isolated');
  assert.equal(JSON.parse(requests[0].body).data.attributes.metric.data.attributes.name, 'FORMAL collective SMS application reviewed (test)');
});
