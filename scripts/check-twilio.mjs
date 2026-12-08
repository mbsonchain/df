import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {test} from 'node:test';
import {build} from 'esbuild';

// Exercise the Oxygen-compatible provider and webhook code without a Shopify or Twilio account.
async function bundle(preview) {
  const built = await build({
    stdin: {
      contents: "export * from './app/lib/twilio.server'; export * from './app/lib/twilio-webhooks.server';",
      resolveDir: process.cwd(),
    },
    bundle: true, format: 'esm', platform: 'node', write: false,
    define: {'import.meta.env': JSON.stringify({DEV: false, VITE_FORMAL_PREVIEW: String(preview)})},
    plugins: [{
      name: 'stub-external-state',
      setup(b) {
        b.onResolve({filter: /^\.\/(messaging-store|twilio-account)\.server$/}, args => ({path: args.path, namespace: 'stub'}));
        b.onLoad({filter: /.*/, namespace: 'stub'}, ({path}) => ({contents: path.includes('twilio-account')
          ? "export async function getTwilioAccountStatus(env) { return env.fixtureAccountType; }"
          : "export async function recordTwilioStatus(env, value) { await env.record(value); } export const recordTwilioInbound = recordTwilioStatus;",
        }));
      },
    }],
  });
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].contents).toString('base64'));
}

const production = await bundle(false);
const preview = await bundle(true);
const env = {
  FORMAL_SITE_ORIGIN: 'https://desertformal.com', FORMAL_TWILIO_LIVE_SENDS: 'true', FORMAL_SMS_SENDING_COUNTRIES: 'US,CA',
  TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32), TWILIO_AUTH_TOKEN: 'unit-test-only',
  TWILIO_MESSAGING_SERVICE_SID: 'MG' + '2'.repeat(32), TWILIO_RCS_MESSAGING_SERVICE_SID: 'MG' + '3'.repeat(32),
  fixtureAccountType: 'full',
};
const sid = 'SM' + 'a'.repeat(32);
const text = {deliveryId: '4'.repeat(64), phone: '+14155550123', body: 'FORMAL test message', channel: 'sms'};

test('paused, trial, unverified, non-US/Canada, and preview sends do not submit any messages', async t => {
  const noFetch = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected send'); });
  assert.equal((await preview.sendTwilioMessage(env, text)).state, 'not-configured');
  for (const override of [{fixtureAccountType: 'trial'}, {fixtureAccountType: 'unverified'}, {FORMAL_TWILIO_LIVE_SENDS: ''},
    {FORMAL_SITE_ORIGIN: 'https://example.com'}, {TWILIO_API_KEY_SID: 'SK' + '5'.repeat(32)}]) {
    assert.equal((await production.sendTwilioMessage({...env, ...override}, text)).state, 'not-configured');
  }
  assert.equal((await production.sendTwilioMessage(env, {...text, phone: '+447700900123'})).state, 'rejected');
  assert.equal(noFetch.mock.callCount(), 0);
});

test('one POST per send, plain E.164 for SMS fallback, opaque callback correlation, no fallback after ambiguous responses', async t => {
  const calls = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({url, init});
    return Response.json({sid}, {status: 201});
  });
  for (const channel of ['sms', 'rcs']) {
    const outcome = await production.sendTwilioMessage(env, {...text, channel});
    assert.deepEqual(outcome, {state: 'accepted', sid});
    const {url, init} = calls.at(-1);
    assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/' + env.TWILIO_ACCOUNT_SID + '/Messages.json');
    assert.equal(init.body.get('To'), text.phone);
    assert.equal(init.body.get('MessagingServiceSid'), channel === 'rcs' ? env.TWILIO_RCS_MESSAGING_SERVICE_SID : env.TWILIO_MESSAGING_SERVICE_SID);
    assert.equal(init.body.get('StatusCallback'), env.FORMAL_SITE_ORIGIN + '/api/twilio/status?id=' + text.deliveryId);
  }
  fetch.mock.mockImplementation(async () => {throw Error('Connection closed');});
  assert.deepEqual(await production.sendTwilioMessage(env, text), {state: 'unknown'});
  fetch.mock.mockImplementation(async () => new Response(null, {status: 502}));
  assert.deepEqual(await production.sendTwilioMessage(env, text), {state: 'unknown'});
  fetch.mock.mockImplementation(async () => Response.json({code: 21610}, {status: 400}));
  assert.deepEqual(await production.sendTwilioMessage(env, text), {state: 'rejected', code: '21610'});
  assert.equal(fetch.mock.callCount(), 5);
});

function webhook(path, fields, {signedPath = path, key = env.TWILIO_AUTH_TOKEN, account = env.TWILIO_ACCOUNT_SID} = {}) {
  const body = new URLSearchParams({AccountSid: account, MessagingServiceSid: env.TWILIO_MESSAGING_SERVICE_SID, MessageSid: sid, ...fields});
  let data = env.FORMAL_SITE_ORIGIN + signedPath;
  for (const [name, value] of [...body.entries()].sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)) data += name + value;
  const signature = createHmac('sha1', key).update(data).digest('base64');
  return new Request(env.FORMAL_SITE_ORIGIN + path, {method: 'POST', headers: {'X-Twilio-Signature': signature}, body});
}

test('the signed inbound handler stores opt-outs without a second auto-reply and preserves unrelated inbox text', async () => {
  const events = [];
  const config = {...env, FORMAL_TWILIO_LIVE_SENDS: 'false', record: async e => events.push(e)};
  const path = '/api/twilio/inbound';
  const base = {From: text.phone, Body: 'REVOKE', UnrecognizedProviderField: 'val+,雪'};
  const valid = await production.receiveTwilioInbound(webhook(path, base), config);
  assert.equal(valid.status, 200);
  assert.equal(await valid.text(), '<Response/>');
  assert.equal(events.at(-1).optOut, 'STOP');
  for (const [body, optOut] of [['SUPPORT', 'HELP'], ['a question', null]]) {
    const fields = {...base, From: 'rcs:' + text.phone, Body: body, ...(optOut ? {OptOutType: optOut} : {})};
    assert.equal((await production.receiveTwilioInbound(webhook(path, fields), config)).status, 200);
    assert.deepEqual(events.at(-1), {sid, phone: text.phone, body, optOut, channel: 'rcs'});
  }
  for (const request of [webhook(path, base, {key: 'wrong'}), webhook(path, base, {account: 'AC' + '9'.repeat(32)}),
    webhook(path, {...base, MessagingServiceSid: 'MG' + '9'.repeat(32)})]) {
    assert.equal((await production.receiveTwilioInbound(request, config)).status, 403);
  }
  assert.equal(events.length, 3);
  assert.equal((await production.receiveTwilioInbound(webhook(path, base), {...config, record: () => {throw Error('Busy');}})).status, 503);
});

test('a status callback binds the exact URL and maps RCS read receipts', async () => {
  const events = [];
  const config = {...env, record: async e => events.push(e)};
  const path = '/api/twilio/status?id=' + text.deliveryId;
  const fields = {MessageStatus: 'delivered', ChannelPrefix: 'rcs', EventType: 'READ'};
  assert.equal((await production.receiveTwilioStatus(webhook(path, fields), config)).status, 204);
  assert.deepEqual(events, [{deliveryId: text.deliveryId, sid, status: 'read', errorCode: null, channel: 'rcs'}]);
  assert.equal((await production.receiveTwilioStatus(webhook(path, fields, {signedPath: '/api/twilio/status'}), config)).status, 403);
  assert.equal(events.length, 1);
});
