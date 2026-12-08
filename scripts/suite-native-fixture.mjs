// Shared provider fixture for the built worker integration. It never uses the network.
import assert from 'node:assert/strict';

export const verifyService = 'VA' + '3'.repeat(32);
const goodCode = '246813';

export function verificationProvider(accountSid) {
  const checks = new Map();
  const requests = [];
  async function handle(request) {
    const path = new URL(request.url).pathname;
    if (request.method === 'GET') {
      const limitSid = 'RK' + '1'.repeat(32);
      if (path === `/v2/Services/${verifyService}/RateLimits`) return Response.json({rate_limits: [
        {sid: limitSid, unique_name: 'formal_owner', service_sid: verifyService, account_sid: accountSid},
      ]});
      assert.equal(path, `/v2/Services/${verifyService}/RateLimits/${limitSid}/Buckets`);
      const bucket = {rate_limit_sid: limitSid, service_sid: verifyService, account_sid: accountSid};
      return Response.json({buckets: [{...bucket, interval: 600, max: 3}, {...bucket, interval: 86400, max: 8}]});
    }
    assert.equal(request.method, 'POST');
    const payload = new URLSearchParams(await request.text());
    requests.push({path, payload});
    if (path === `/v2/Services/${verifyService}/Verifications`) {
      const phone = payload.get('To');
      assert.match(phone, /^\+\d+$/);
      assert.equal(payload.get('Channel'), 'sms');
      const sid = `VE${String(checks.size + 1).padStart(32, '0')}`;
      const check = {sid, to: phone, channel: 'sms', service_sid: verifyService, account_sid: accountSid, status: 'pending', valid: false};
      checks.set(sid, check);
      return Response.json(check, {status: 201});
    }
    assert.equal(path, `/v2/Services/${verifyService}/VerificationCheck`);
    const check = checks.get(payload.get('VerificationSid'));
    if (!check || check.status === 'approved') return Response.json({code: 20404}, {status: 404});
    if (payload.get('Code') === goodCode) {
      check.status = 'approved';
      check.valid = true;
    }
    return Response.json(check);
  }
  return {handle, requests};
}

function cookie(response, name) {
  const header = response.headers.getSetCookie().find(value => value.startsWith(name + '='));
  assert.ok(header, `Missing ${name} cookie on HTTP ${response.status}`);
  assert.match(header, /HttpOnly/i);
  assert.match(header, /Secure/i);
  assert.match(header, /Path=\//i);
  return header.split(';')[0];
}

async function after(milliseconds, callback) {
  const saved = Date.now;
  const time = saved() + milliseconds;
  try {
    Date.now = () => time;
    return await callback();
  } finally { Date.now = saved; }
}

export async function checkNativeIdentity({siteRequest, env, verify, apply, member, outgoing}) {
  const native = {...env, FORMAL_IDENTITY_PROVIDER: 'twilio', PUBLIC_CLERK_PUBLISHABLE_KEY: '', CLERK_SECRET_KEY: '',
    FORMAL_OWNER_USERNAME: 'formal-owner', FORMAL_OWNER_PASSWORD: 'Owner-fixture-Password16!', FORMAL_OWNER_PHONE: '+12025550190',
    TWILIO_VERIFY_SERVICE_SID: verifyService};
  const visit = (path, session = '', options = {}) => siteRequest(path, {requestEnv: native, headers: {cookie: session}, ...options});
  const ownerPost = (form, session) => visit('/owner', session, {form});
  const account = (form, session) => visit('/api/collective/account', session, {form});
  const denied = async (path, session, options) => {
    const result = await visit(path, session, options);
    assert.ok([302, 303, 401, 403].includes(result.status), `${path} unexpectedly returned ${result.status}`);
    assert.match(result.headers.get('cache-control') ?? '', /no-store/);
  };
  const login = {intent: 'start', username: native.FORMAL_OWNER_USERNAME, password: native.FORMAL_OWNER_PASSWORD};
  const ownerPage = await visit('/owner');
  assert.equal(ownerPage.status, 200);
  assert.ok(!(await ownerPage.text()).includes(native.FORMAL_OWNER_PHONE));
  const before = verify.requests.length;
  await denied('/admin/messaging');
  const bad = await ownerPost({...login, password: 'bad-password'});
  assert.ok(bad.status >= 400);
  assert.equal(verify.requests.length, before, 'A bad owner password must not trigger an SMS');
  const started = await ownerPost(login);
  assert.equal(started.status, 303);
  assert.equal(verify.requests.at(-1).payload.get('To'), native.FORMAL_OWNER_PHONE);
  assert.deepEqual(JSON.parse(verify.requests.at(-1).payload.get('RateLimits')), {formal_owner: 'owner'});
  const firstFactor = cookie(started, '__Host-formal-owner');
  await denied('/admin/messaging', firstFactor);
  const beforeExpiryCheck = verify.requests.length;
  const expiredCode = await after(11 * 60_000, () => ownerPost({intent: 'check', code: goodCode}, firstFactor));
  assert.ok(expiredCode.status >= 400);
  assert.equal(verify.requests.length, beforeExpiryCheck, 'The platform should expire its own challenge before contacting Verify');
  assert.ok((await ownerPost({intent: 'check', code: '000000'}, firstFactor)).status >= 400);
  const finished = await ownerPost({intent: 'check', code: goodCode}, firstFactor);
  assert.equal(finished.status, 303);
  const ownerSession = cookie(finished, '__Host-formal-owner');
  assert.notEqual(ownerSession, firstFactor);
  for (const path of ['/admin/messaging', '/admin/collective', '/admin/onboarding', '/admin/messaging-connection', '/network/archive/ghost-town']) {
    assert.equal((await visit(path, ownerSession)).status, 200, `Native owner should reach ${path}`);
  }
  const repeat = await ownerPost({intent: 'check', code: goodCode}, firstFactor);
  assert.ok(repeat.status >= 400, 'A consumed verification code must not mint another owner session');
  await denied('/admin/messaging', ownerSession, {requestEnv: {...native, FORMAL_OWNER_PASSWORD: 'Rotated-fixture-Password17!'}});
  await after(8 * 86400_000, () => denied('/admin/messaging', ownerSession));
  const ownerLoggedOut = await ownerPost({intent: 'logout'}, ownerSession);
  assert.equal(ownerLoggedOut.status, 303);
  assert.match(ownerLoggedOut.headers.get('set-cookie') || '', /max-age=0/i);
  await denied('/admin/messaging', cookie(ownerLoggedOut, '__Host-formal-owner'));

  const memberPerson = {phone: '+14165550191'};
  const username = 'fixturemember';
  const password = 'Long-member-fixture-password-42';
  assert.equal((await apply(memberPerson, false, {}, native)).status, 204);
  const rowsOwnerLogin = await ownerPost(login);
  const secondOwnerOtp = await ownerPost({intent: 'check', code: goodCode}, cookie(rowsOwnerLogin, '__Host-formal-owner'));
  const reviewer = cookie(secondOwnerOtp, '__Host-formal-owner');
  const review = intent => {
    const row = member(memberPerson);
    return visit('/admin/collective', reviewer, {form: {intent, id: row.id, revision: String(row.revision)}});
  };
  const initialMsgs = outgoing.length;
  assert.equal((await review('approve')).status, 200);
  assert.equal(outgoing.length, initialMsgs + 1);
  const link = outgoing.at(-1).params.get('Body').match(/https?:\/\/[^\s]+/)[0];
  const landed = await visit(link);
  assert.equal(landed.status, 302);
  const inviteCookie = landed.headers.getSetCookie()[0].split(';')[0];
  const badClaims = verify.requests.length;
  assert.ok((await account({intent: 'claim-start', phone: memberPerson.phone})).status >= 400);
  assert.ok((await account({intent: 'claim-start', phone: '+12025550192'}, inviteCookie)).status >= 400);
  assert.equal(verify.requests.length, badClaims);
  const memberStart = await account({intent: 'claim-start', phone: memberPerson.phone}, inviteCookie);
  assert.equal(memberStart.status, 200);
  assert.equal((await memberStart.json()).step, 'verify');
  const challenge = inviteCookie + '; ' + cookie(memberStart, '__Host-formal-member');
  await denied('/network/archive/ghost-town', challenge);
  const finishForm = {intent: 'claim-finish', username, password, code: goodCode};
  assert.ok((await account({...finishForm, code: '000000'}, challenge)).status >= 400);
  const enrolled = await account(finishForm, challenge);
  assert.equal(enrolled.status, 200, 'Valid invite + completed SMS challenge should create a member account');
  const memberSession = cookie(enrolled, '__Host-formal-member');
  assert.equal(member(memberPerson).status, 'active');
  assert.ok((await account(finishForm, challenge)).status >= 400);
  assert.equal((await visit('/network/archive/ghost-town', memberSession)).status, 200);
  await denied('/admin/collective', memberSession);
  await denied('/admin/onboarding', memberSession);
  await denied('/admin/messaging', memberSession);
  const out = await account({intent: 'logout'}, memberSession);
  assert.equal(out.status, 200);
  assert.match(out.headers.get('set-cookie') ?? '', /max-age=0/i);
  await denied('/network/archive/ghost-town', cookie(out, '__Host-formal-member'));
  await denied('/network/archive/ghost-town', memberSession);
  const credentials = {intent: 'login', username, password};
  assert.ok((await account({...credentials, password: password + 'typo'})).status >= 400);
  const noSms = {...native, TWILIO_ACCOUNT_SID: '', TWILIO_AUTH_TOKEN: '', TWILIO_VERIFY_SERVICE_SID: '', FORMAL_TWILIO_LIVE_SENDS: undefined};
  const activeMember = member(memberPerson);
  const verifyCalls = verify.requests.length;
  const sentMessages = outgoing.length;
  const relogin = await visit('/api/collective/account', '', {form: credentials, requestEnv: noSms});
  assert.equal(relogin.status, 200);
  const session = cookie(relogin, '__Host-formal-member');
  assert.equal((await visit('/network/archive/ghost-town', session, {requestEnv: noSms})).status, 200);
  assert.deepEqual(member(memberPerson), activeMember, 'Password login must preserve the existing approved roster record');
  assert.equal(verify.requests.length, verifyCalls, 'Existing members can sign in without a verification service');
  assert.equal(outgoing.length, sentMessages);
  assert.equal((await visit('/network/archive/ghost-town', session)).status, 200);
  await after(8 * 86400_000, () => denied('/network/archive/ghost-town', session));
  const reset = await account({intent: 'reset-start', username});
  assert.equal(reset.status, 200);
  assert.equal(verify.requests.at(-1).payload.get('To'), memberPerson.phone);
  const resetChallenge = cookie(reset, '__Host-formal-member');
  const newPassword = password + 'renewed';
  assert.equal((await account({intent: 'reset-finish', password: newPassword, code: goodCode}, resetChallenge)).status, 200);
  await denied('/network/archive/ghost-town', session);
  assert.ok((await account(credentials)).status >= 400);
  const afterReset = await account({...credentials, password: newPassword});
  assert.equal(afterReset.status, 200);
  const updatedSession = cookie(afterReset, '__Host-formal-member');
  assert.equal((await visit('/network/archive/ghost-town', updatedSession)).status, 200);
  assert.equal((await review('revoke')).status, 200);
  await denied('/network/archive/ghost-town', updatedSession);
  assert.ok((await account({...credentials, password: newPassword})).status >= 400);
}

export async function checkPreviewTrialOwner({worker, env, fields}) {
  const origin = 'https://owner-preview.o2.myshopify.dev';
  const sid = 'VE' + '9'.repeat(32);
  const settings = {...env, FORMAL_IDENTITY_PROVIDER: 'twilio', FORMAL_SITE_ORIGIN: origin,
    FORMAL_VERIFY_PREVIEW_ORIGIN: origin, FORMAL_PREVIEW_VERIFY_TRIAL: 'true',
    TWILIO_PREVIEW_ACCOUNT_SID: 'AC' + '8'.repeat(32), TWILIO_PREVIEW_VERIFY_SERVICE_SID: 'VA' + '7'.repeat(32),
    TWILIO_PREVIEW_AUTH_TOKEN: 'offline-preview-only', FORMAL_PREVIEW_OWNER_PHONE: '+12025550195',
    FORMAL_PREVIEW_OWNER_USERNAME: 'preview-owner', FORMAL_PREVIEW_OWNER_PASSWORD: 'preview-fixture-password'};
  const site = (path, form, session = '', requestEnv = settings) => worker.fetch(new Request(origin + path, {
    method: form ? 'POST' : 'GET', body: form ? new URLSearchParams(form) : undefined,
    headers: {'user-agent':'Googlebot', origin, cookie: session},
  }), requestEnv, {waitUntil() {}});
  const baseFetch = globalThis.fetch;
  const calls = [];
  let consumed = false;
  const row = {to:settings.FORMAL_PREVIEW_OWNER_PHONE, service_sid:settings.TWILIO_PREVIEW_VERIFY_SERVICE_SID,
    account_sid:settings.TWILIO_PREVIEW_ACCOUNT_SID, channel:'sms', sid};
  globalThis.fetch = async (input, init) => {
    const req = new Request(input, init), url = new URL(req.url);
    if (!['verify.twilio.com','api.twilio.com'].includes(url.hostname)) return baseFetch(input, init);
    calls.push(url.pathname);
    assert.equal(req.headers.get('authorization'), 'Basic ' + btoa(row.account_sid + ':' + settings.TWILIO_PREVIEW_AUTH_TOKEN));
    if (url.hostname === 'api.twilio.com') {
      assert.equal(req.method, 'GET');
      assert.equal(url.pathname, '/2010-04-01/Accounts/' + row.account_sid + '.json');
      return Response.json({sid:row.account_sid, type:'Trial', status:'active'});
    }
    const form = Object.fromEntries(new URLSearchParams(await req.text()));
    assert.equal(req.method, 'POST');
    if (url.pathname === '/v2/Services/' + row.service_sid + '/Verifications') {
      assert.deepEqual(form, {Channel:'sms', To:row.to});
      return Response.json({...row, status:'pending', valid:false}, {status:201});
    }
    assert.equal(url.pathname, '/v2/Services/' + row.service_sid + '/VerificationCheck');
    assert.deepEqual(form, {To:row.to, Code:goodCode});
    if (consumed) return Response.json({code:20404}, {status:404});
    consumed = true;
    return Response.json({...row, status:'approved', valid:true});
  };
  try {
    assert.match(await (await site('/owner')).text(), /text me a code/);
    const start = {intent:'start', username:settings.FORMAL_PREVIEW_OWNER_USERNAME, password:settings.FORMAL_PREVIEW_OWNER_PASSWORD};
    assert.equal((await site('/owner', {...start, password:'wrong'})).status, 403);
    assert.deepEqual(calls, []);
    const first = await site('/owner', start);
    assert.equal(first.status, 303);
    const challenge = cookie(first, '__Host-formal-owner');
    assert.match(await (await site('/owner', null, challenge)).text(), /code sent to your phone/);
    assert.notEqual((await site('/network/archive', null, challenge)).status, 200);
    const submit = {intent:'check', code:goodCode};
    const finished = await site('/owner', submit, challenge);
    assert.equal(finished.status, 303);
    assert.equal(finished.headers.get('location'), '/admin/messaging');
    const session = cookie(finished, '__Host-formal-owner');
    assert.notEqual(session, challenge);
    assert.equal((await site('/admin/messaging', null, session)).status, 200);
    assert.equal((await site('/network/archive/ghost-town', null, session)).status, 200);
    assert.notEqual((await site('/network/archive', null, session, {...settings, FORMAL_PREVIEW_VERIFY_TRIAL:'false'})).status, 200);
    assert.equal((await site('/owner', submit, challenge)).status, 403);
    for (const [action, count] of [['start',1], ['check',2]]) {
      const field = fields.get('formal_preview_trial_owner_attempts/' + action);
      assert.equal(JSON.parse(field.value).length, count);
    }
    assert.equal(calls.filter(path => path.endsWith('/Verifications')).length, 1);
    console.log('Private trial preview owner sign-in, session, replay and attempt ledger passed.');
  } finally {globalThis.fetch = baseFetch;}
}
