import assert from 'node:assert/strict';
import {test} from 'node:test';
import {build} from 'esbuild';

async function adapter(preview, dev = false, trialStore = false) {
  // Exercise the real preview-origin checks and rate-limit policy with only Shopify storage replaced.
  const plugins = trialStore ? [{name:'offline-store', setup(b) {
    b.onResolve({filter:/^\.\/collective-shopify\.server$/}, a => ({path:a.path,namespace:'offline'}));
    b.onLoad({filter:/.*/,namespace:'offline'}, () => ({contents:`
      export async function readField(env, kind, key) {
        if (env.fixtureBudget === 'unavailable') throw Error('offline');
        const times = env.fixtureBudget === 'limited' ? Array.from({length: key === 'start' ? 3 : 5}, () => Date.now()) : null;
        return {key, value:times, digest:times ? 'read' : null, namespace:'formal_preview_trial_owner_attempts'};
      }
      export async function writeFields() {return true;}
    `}));
  }}] : [];
  const bundle = await build({entryPoints: ['app/lib/twilio-verify.server.ts'], bundle: true, format: 'esm', platform: 'node', write: false, plugins,
    define: {'import.meta.env': JSON.stringify({DEV: dev, VITE_FORMAL_PREVIEW: String(preview)})}});
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
}

const production = await adapter(false);
const preview = await adapter(true);
const dev = await adapter(false, true);
const env = {TWILIO_ACCOUNT_SID: 'AC' + 'a'.repeat(32), TWILIO_AUTH_TOKEN: 'offline-verify-fixture',
  TWILIO_VERIFY_SERVICE_SID: 'VA' + 'a'.repeat(32), FORMAL_SITE_ORIGIN: 'https://desertformal.com',
  FORMAL_SMS_SENDING_COUNTRIES: 'US,CA', FORMAL_OWNER_PHONE: '+14155550199'};
const sandbox = {...env, TWILIO_PREVIEW_ACCOUNT_SID: 'AC' + 'b'.repeat(32), TWILIO_PREVIEW_AUTH_TOKEN: 'offline-preview-fixture',
  TWILIO_PREVIEW_VERIFY_SERVICE_SID: 'VA' + 'b'.repeat(32), FORMAL_VERIFY_PREVIEW_ORIGIN: 'https://isolated-preview.example'};
const sid = 'VE' + '1'.repeat(32);
const phone = env.FORMAL_OWNER_PHONE;
const request = (origin=env.FORMAL_SITE_ORIGIN) => new Request(origin + '/owner', {method: 'POST', headers: {Origin: origin}});
const row = {to: phone, sid, service_sid: env.TWILIO_VERIFY_SERVICE_SID, account_sid: env.TWILIO_ACCOUNT_SID, channel: 'sms', status: 'pending', valid: false};

test('origin and environment bindings cannot mix production and preview credentials or destinations', async t => {
  const f = t.mock.method(globalThis, 'fetch', async () => {throw Error('unexpected network request');});
  for (const [mode, config, url] of [
    [production, sandbox, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN],
    [preview, sandbox, env.FORMAL_SITE_ORIGIN], [preview, env, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN],
    [dev, env, env.FORMAL_SITE_ORIGIN],
    [preview, {...sandbox, TWILIO_PREVIEW_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID}, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN],
    [preview, {...sandbox, TWILIO_PREVIEW_VERIFY_SERVICE_SID: env.TWILIO_VERIFY_SERVICE_SID}, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN],
    [preview, {...sandbox, TWILIO_PREVIEW_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN}, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN],
    [preview, {...sandbox, FORMAL_VERIFY_PREVIEW_ORIGIN: env.FORMAL_SITE_ORIGIN}, env.FORMAL_SITE_ORIGIN],
  ]) {
    assert.equal(mode.verifySmsConfigured(config, url), false);
    assert.deepEqual(await mode.startSmsVerification(config, request(url), phone, 'member'), {status: 'unavailable'});
  }
  assert.equal(preview.verifySmsConfigured(sandbox, sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN), true);
  assert.equal(production.verifySmsConfigured(env, env.FORMAL_SITE_ORIGIN), true);
  for (const req of [new Request(env.FORMAL_SITE_ORIGIN), new Request(env.FORMAL_SITE_ORIGIN, {method: 'POST', headers:{Origin:'https://other.example'}})]) {
    assert.deepEqual(await production.startSmsVerification(env, req, phone), {status: 'unavailable'});
  }
  assert.deepEqual(await production.startSmsVerification(env, request(), '+447400123456'), {status: 'invalid'});
  assert.equal(await production.checkSmsVerification(env, request(), phone, 'other', '123456'), 'invalid');
  assert.equal(await production.checkSmsVerification(env, request(), phone, sid, 'a23456'), 'invalid');
  assert.equal(f.mock.callCount(), 0);
});

test('a configured preview uses only its own Verify service and credentials', async t => {
  const requestUrl = sandbox.FORMAL_VERIFY_PREVIEW_ORIGIN;
  const fixture = {...row, account_sid:sandbox.TWILIO_PREVIEW_ACCOUNT_SID, service_sid:sandbox.TWILIO_PREVIEW_VERIFY_SERVICE_SID};
  const f = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://verify.twilio.com/v2/Services/' + sandbox.TWILIO_PREVIEW_VERIFY_SERVICE_SID + '/Verifications');
    assert.equal(init.headers.Authorization, 'Basic ' + btoa(sandbox.TWILIO_PREVIEW_ACCOUNT_SID + ':' + sandbox.TWILIO_PREVIEW_AUTH_TOKEN));
    return Response.json(fixture, {status:201});
  });
  assert.deepEqual(await preview.startSmsVerification(sandbox, request(requestUrl), phone), {status:'pending', sid});
  assert.equal(f.mock.callCount(), 1);
});

const rule = {sid:'RK' + '1'.repeat(32), unique_name:'formal_owner', service_sid:env.TWILIO_VERIFY_SERVICE_SID, account_sid:env.TWILIO_ACCOUNT_SID};
const ownerBuckets = [{interval:600, max:3}, {interval:86400, max:8}].map(bucket => ({...bucket, account_sid:rule.account_sid, service_sid:rule.service_sid, rate_limit_sid:rule.sid}));

test('owner verification sends nothing if its number or provider-owned limits are absent or misbound', async t => {
  let buckets = [];
  let rules = [];
  const f = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.method, 'GET');
    return Response.json(url.includes('/Buckets?') ? {buckets} : {rate_limits:rules});
  });
  const result = () => production.startSmsVerification({...env}, request(), phone, 'owner');
  assert.deepEqual(await production.startSmsVerification({...env, FORMAL_OWNER_PHONE:'+14155550188'}, request(), phone, 'owner'), {status:'invalid'});
  assert.equal(f.mock.callCount(), 0);
  assert.deepEqual(await result(), {status:'unavailable'});
  rules = [rule];
  for (const invalid of [[], [ownerBuckets[0]], ownerBuckets.map(row => ({...row, rate_limit_sid:'RK'+'9'.repeat(32)})),
    ownerBuckets.map(row => ({...row, max:90})), ownerBuckets.map(row => ({...row, account_sid:'AC'+'d'.repeat(32)}))]) {
    buckets = invalid;
    assert.deepEqual(await result(), {status:'unavailable'});
  }
});

test('owner starts submit a shared limiter and the server accepts only a matching pending SMS challenge', async t => {
  const calls = [];
  let provider = row;
  const f = t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (init.method === 'GET') return Response.json(url.includes('/Buckets?') ? {buckets:ownerBuckets} : {rate_limits:[rule]});
    calls.push({url, init});
    return Response.json(provider, {status: 201});
  });
  assert.deepEqual(await production.startSmsVerification(env, request(), phone, 'owner'), {status: 'pending', sid});
  assert.equal(calls[0].url, 'https://verify.twilio.com/v2/Services/' + env.TWILIO_VERIFY_SERVICE_SID + '/Verifications');
  assert.deepEqual(Object.fromEntries(calls[0].init.body), {Channel:'sms', To:phone, RateLimits:'{"formal_owner":"owner"}'});
  for (const wrong of [{status:'approved'}, {account_sid:'AC'+'c'.repeat(32)}, {service_sid:'VA'+'c'.repeat(32)}, {to:'+14155550188'}, {channel:'email'}, {sid:'bad'}]) {
    provider = {...row, ...wrong};
    assert.deepEqual(await production.startSmsVerification(env, request(), phone), {status:'unavailable'});
  }
  f.mock.mockImplementation(async () => Response.json({code:60203},{status:429}));
  assert.deepEqual(await production.startSmsVerification(env, request(), phone, 'owner'), {status:'limited'});
  assert.equal(f.mock.callCount(), 10);
});

test('Verify checks bind the specific attempt, service, account, channel and phone before approval', async t => {
  const calls = [];
  const approved = {...row, status:'approved', valid:true};
  let provider = approved;
  const f = t.mock.method(globalThis, 'fetch', async (url, init) => {calls.push({url, init}); return Response.json(provider);});
  assert.equal(await production.checkSmsVerification(env, request(), phone, sid, '123456'), 'approved');
  assert.equal(calls[0].url, 'https://verify.twilio.com/v2/Services/' + env.TWILIO_VERIFY_SERVICE_SID + '/VerificationCheck');
  assert.deepEqual(Object.fromEntries(calls[0].init.body), {VerificationSid:sid, Code:'123456'});
  for (const wrong of [{valid:false}, {status:'pending'}, {account_sid:'AC'+'c'.repeat(32)}, {service_sid:'VA'+'c'.repeat(32)}, {to:'+14155550188'},
    {channel:'call'}, {sid:'VE'+'0'.repeat(32)}, {valid:'true'}]) {
    provider = {...approved, ...wrong};
    assert.equal(await production.checkSmsVerification(env, request(), phone, sid, '123456'), 'invalid');
  }
  f.mock.mockImplementation(async () => Response.json({code:20404}, {status:404}));
  assert.equal(await production.checkSmsVerification(env, request(), phone, sid, '123456'), 'invalid');
  f.mock.mockImplementation(async () => {throw Error('temporary provider failure');});
  assert.equal(await production.checkSmsVerification(env, request(), phone, sid, '123456'), 'unavailable');
  assert.equal(f.mock.callCount(), 11);
});

const trialPreview = await adapter(true, false, true);
const trialOrigin = 'https://staging-formal.o2.myshopify.dev';
const trialEnv = {...sandbox, FORMAL_PREVIEW_VERIFY_TRIAL:'true', FORMAL_PREVIEW_OWNER_PHONE:phone,
  FORMAL_SITE_ORIGIN:trialOrigin, FORMAL_VERIFY_PREVIEW_ORIGIN:trialOrigin, FORMAL_SHOPIFY_SHOP:'formal-fixture.myshopify.com',
  FORMAL_SHOPIFY_CLIENT_ID:'fixture-client', FORMAL_SHOPIFY_CLIENT_SECRET:'fixture-installation'};
const trialAccount = {sid:sandbox.TWILIO_PREVIEW_ACCOUNT_SID, status:'active', type:'Trial'};
const trialRow = {...row, service_sid:sandbox.TWILIO_PREVIEW_VERIFY_SERVICE_SID, account_sid:trialAccount.sid};
const checkTrial = (settings, code = '123456') => trialPreview.checkSmsVerification(settings, request(trialOrigin), phone, sid, code, 'owner');

test('private trial sends To and Channel only; To+Code approval must match the signed challenge and recipient', async t => {
  let payload = trialRow;
  const posts = [];
  let accountChecks = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(init.headers.Authorization, 'Basic '+btoa(sandbox.TWILIO_PREVIEW_ACCOUNT_SID+':'+sandbox.TWILIO_PREVIEW_AUTH_TOKEN));
    if (init.method === 'GET') {
      assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/'+trialAccount.sid+'.json');
      accountChecks++;
      return Response.json(trialAccount);
    }
    const start = payload.status === 'pending';
    assert.equal(url, 'https://verify.twilio.com/v2/Services/'+trialRow.service_sid + (start ? '/Verifications' : '/VerificationCheck'));
    posts.push(Object.fromEntries(init.body));
    return Response.json(payload, {status:start ? 201 : 200});
  });
  assert.equal(trialPreview.verifySmsConfigured(trialEnv,trialOrigin,'owner'),true);
  assert.equal(trialPreview.verifySmsConfigured(trialEnv,trialOrigin),false);
  assert.deepEqual(await trialPreview.startSmsVerification(trialEnv,request(trialOrigin),phone,'owner'),{status:'pending',sid});
  const approved = {...trialRow,status:'approved',valid:true};
  payload = approved;
  assert.equal(await checkTrial(trialEnv),'approved');
  for (const mismatch of [{sid:'VE'+'9'.repeat(32)}, {account_sid:env.TWILIO_ACCOUNT_SID}, {service_sid:env.TWILIO_VERIFY_SERVICE_SID},
    {channel:'call'}, {to:'+14155550188'}, {valid:false}, {status:'expired'}]) {
    payload = {...approved,...mismatch};
    assert.equal(await checkTrial(trialEnv),'invalid');
  }
  assert.deepEqual(posts[0],{Channel:'sms',To:phone});
  assert.ok(posts.slice(1).every(fields => Object.keys(fields).sort().join(',') === 'Code,To' && fields.To === phone && fields.Code === '123456'));
  assert.equal(accountChecks,posts.length);
});

test('private trial refuses members, other phones, origin changes, malformed codes and storage failures before contacting Twilio', async t => {
  const f = t.mock.method(globalThis,'fetch',async () => {throw Error('unexpected network request');});
  for (const [mode,config,url] of [[production,trialEnv,trialOrigin],[dev,trialEnv,trialOrigin],
    [trialPreview,{...trialEnv,FORMAL_SITE_ORIGIN:env.FORMAL_SITE_ORIGIN},trialOrigin],
    [trialPreview,{...trialEnv,FORMAL_VERIFY_PREVIEW_ORIGIN:env.FORMAL_SITE_ORIGIN,FORMAL_SITE_ORIGIN:env.FORMAL_SITE_ORIGIN},env.FORMAL_SITE_ORIGIN],
    [trialPreview,{...trialEnv,FORMAL_SHOPIFY_CLIENT_SECRET:''},trialOrigin]]) {
    assert.equal(mode.verifySmsConfigured(config,url,'owner'),false);
    assert.deepEqual(await mode.startSmsVerification(config,request(url),phone,'owner'),{status:'unavailable'});
  }
  assert.deepEqual(await trialPreview.startSmsVerification(trialEnv,request(trialOrigin),phone),{status:'unavailable'});
  assert.equal(await trialPreview.checkSmsVerification(trialEnv,request(trialOrigin),phone,sid,'123456'),'unavailable');
  assert.deepEqual(await trialPreview.startSmsVerification(trialEnv,request(trialOrigin),'+14155550188','owner'),{status:'invalid'});
  assert.equal(await trialPreview.checkSmsVerification(trialEnv,request(trialOrigin),'+14155550188',sid,'123456','owner'),'invalid');
  assert.equal(await checkTrial(trialEnv,'1234'),'invalid');
  const otherRoute = new Request(trialOrigin+'/api/collective/account',{method:'POST',headers:{Origin:trialOrigin}});
  assert.deepEqual(await trialPreview.startSmsVerification(trialEnv,otherRoute,phone,'owner'),{status:'unavailable'});
  for (const fixtureBudget of ['limited','unavailable']) {
    const settings = {...trialEnv,fixtureBudget};
    assert.deepEqual(await trialPreview.startSmsVerification(settings,request(trialOrigin),phone,'owner'),{status:fixtureBudget});
    assert.equal(await checkTrial(settings),fixtureBudget);
  }
  assert.equal(f.mock.callCount(),0);
});

test('upgraded, inactive or unconfirmed trial account cannot send or check an owner code in trial mode', async t => {
  let account;
  const requests = [];
  t.mock.method(globalThis,'fetch',async (url, init) => {
    requests.push(init.method); return Response.json(account, {status:200});
  });
  for (const change of [{type:'Full'},{status:'suspended'},{sid:env.TWILIO_ACCOUNT_SID},{type:'unexpected'}]) {
    account = {...trialAccount,...change};
    assert.deepEqual(await trialPreview.startSmsVerification(trialEnv,request(trialOrigin),phone,'owner'),{status:'unavailable'});
    assert.equal(await checkTrial(trialEnv),'unavailable');
  }
  assert.deepEqual(requests,Array(8).fill('GET'));
});

const {setupVerify} = await import('./setup-twilio-verify.mjs');
function configurationApi({account = env.TWILIO_ACCOUNT_SID, serviceSid = env.TWILIO_VERIFY_SERVICE_SID, name = 'FORMAL'} = {}) {
  const service = {account_sid:account, sid:serviceSid, friendly_name:name};
  const rate = {account_sid:account, service_sid:service.sid, sid:'RK' + '9'.repeat(32), unique_name:'formal_owner'};
  const state = {services:[], limits:[], buckets:[], mutations:[], requests:[]};
  const base = '/v2/Services';
  const limitPath = base + '/' + service.sid + '/RateLimits';
  const bucketPath = limitPath + '/' + rate.sid + '/Buckets';
  async function request(url, init) {
    const {pathname, origin} = new URL(url);
    assert.equal(origin, 'https://verify.twilio.com');
    assert.equal(init.redirect, 'error');
    state.requests.push([init.method, pathname]);
    const conflict = code => Response.json({code}, {status:400});
    if (init.method === 'GET') {
      if (pathname === base) return Response.json({services:state.services});
      if (pathname === base + '/' + service.sid) return Response.json(service);
      if (pathname === limitPath) return Response.json({rate_limits:state.limits});
      if (pathname === bucketPath) return Response.json({buckets:state.buckets});
    } else if (init.method === 'POST') {
      const fields = Object.fromEntries(init.body);
      if (pathname === base) {
        assert.deepEqual(fields, {FriendlyName:name});
        state.services.push({...service, sid:state.services.some(s => s.sid === service.sid) ? 'VA' + '8'.repeat(32) : service.sid});
      } else if (pathname === limitPath) {
        assert.deepEqual(fields, {UniqueName:'formal_owner'});
        if (state.limits.length) return conflict(60208);
        state.limits.push(rate);
      } else if (pathname === bucketPath) {
        const interval = Number(fields.Interval);
        if (state.buckets.some(b => b.interval === interval)) return conflict(60211);
        state.buckets.push({account_sid:account, service_sid:service.sid, rate_limit_sid:rate.sid,
          sid:'BL'+String(interval).padStart(32,'0'), interval, max:Number(fields.Max)});
      } else if (pathname.startsWith(bucketPath + '/')) {
        const bucket = state.buckets.find(b => b.sid === pathname.split('/').at(-1));
        assert.ok(bucket);
        bucket.max = Number(fields.Max);
      } else throw Error('Unexpected mutation');
      state.mutations.push(pathname);
      return Response.json({}, {status:201});
    }
    throw Error('Unexpected request');
  }
  return {request, state};
}

test('Verify setup dry run writes nothing; concurrent runs for a selected service converge on one policy', async () => {
  const {request, state} = configurationApi();
  const setupEnv = {...env, TWILIO_VERIFY_SERVICE_SID:undefined};
  const plan = await setupVerify(setupEnv, {request, dryRun:true});
  assert.equal(plan.serviceSid, null);
  assert.equal(plan.plan.length, 4);
  assert.equal(state.mutations.length, 0);
  await request('https://verify.twilio.com/v2/Services', {method:'POST', redirect:'error', body:new URLSearchParams({FriendlyName:'FORMAL'})});
  const runs = await Promise.all([setupVerify(env,{request}), setupVerify(setupEnv,{request})]);
  assert.ok(runs.every(r => r.serviceSid === env.TWILIO_VERIFY_SERVICE_SID));
  assert.equal(state.mutations.length, 4);
  assert.deepEqual(state.buckets.map(b => [b.interval,b.max]), [[600,3],[86400,8]]);
  assert.deepEqual((await setupVerify(env,{request})).plan, []);
  state.buckets[0].max = 1;
  state.buckets[1].max = 30;
  await setupVerify(env,{request});
  assert.deepEqual(state.buckets.map(b => [b.interval,b.max]), [[600,1],[86400,8]]);
});

test('simultaneous first service creation stops on duplicate friendly names without modifying either policy', async () => {
  const {request, state} = configurationApi();
  const options = {request};
  const discover = {...env, TWILIO_VERIFY_SERVICE_SID:undefined};
  const results = await Promise.allSettled([setupVerify(discover, options),setupVerify(discover, options)]);
  assert.equal(state.services.length, 2);
  assert.ok(results.every(r => r.status === 'rejected' && /Multiple FORMAL/.test(r.reason.message)));
  assert.equal(state.limits.length, 0);
});

test('Verify setup reconciles an unconfirmed POST without resubmitting and will not select an ambiguous service', async () => {
  const {request, state} = configurationApi();
  let interrupted = false;
  const held = async (url, init) => {
    const result = await request(url, init);
    if (!interrupted && init.method === 'POST') {interrupted = true; throw Error('response lost');}
    return result;
  };
  const setupEnv = {...env, TWILIO_VERIFY_SERVICE_SID:undefined};
  await setupVerify(setupEnv, {request:held});
  assert.equal(state.requests.filter(([method,p]) => method === 'POST' && p === '/v2/Services').length,1);
  state.services.push({...state.services[0], sid:'VA'+'0'.repeat(32)});
  await assert.rejects(() => setupVerify(setupEnv,{request}), /Multiple FORMAL/);
  const before = state.requests.length;
  await assert.rejects(() => setupVerify({...sandbox, TWILIO_PREVIEW_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID},{request,preview:true}), /separate Twilio/);
  assert.equal(state.requests.length,before);
});

const paidSid = 'VA' + '7'.repeat(32);
function previewSetup() {
  const account = sandbox.TWILIO_PREVIEW_ACCOUNT_SID;
  const api = configurationApi({account, serviceSid:paidSid, name:'FORMAL Preview'});
  const state = api.state;
  state.identity = {sid:account, status:'active', type:'Full'};
  state.services.push({account_sid:account,sid:trialEnv.TWILIO_PREVIEW_VERIFY_SERVICE_SID,friendly_name:'FORMAL'},
    {account_sid:account,sid:env.TWILIO_VERIFY_SERVICE_SID,friendly_name:'FORMAL'});
  const accountUrl = 'https://api.twilio.com/2010-04-01/Accounts/' + account + '.json';
  return {state, request:async (url, init) => {
    if (url !== accountUrl) return api.request(url, init);
    state.requests.push([init.method, new URL(url).pathname]);
    assert.equal(init.method, 'GET');
    assert.equal(init.headers.Authorization,'Basic '+btoa(account+':'+sandbox.TWILIO_PREVIEW_AUTH_TOKEN));
    return Response.json(state.identity);
  }};
}

test('after-trial must verify the same active Full preview account before touching Verify', async () => {
  const {request, state} = previewSetup();
  await assert.rejects(() => setupVerify(trialEnv,{afterTrial:true,request}), /requires --preview/);
  await assert.rejects(() => setupVerify({...trialEnv, TWILIO_PREVIEW_VERIFY_SERVICE_SID:undefined},
    {preview:true,afterTrial:true,request}), /current preview service/);
  assert.equal(state.requests.length,0);
  const full = state.identity;
  for (const change of [{type:'Trial'}, {status:'suspended'}, {sid:env.TWILIO_ACCOUNT_SID}, {type:undefined}]) {
    state.identity = {...full,...change};
    await assert.rejects(() => setupVerify(trialEnv,{preview:true,afterTrial:true,request}), /same preview account/);
  }
  assert.equal(state.requests.length,4);
  assert.ok(state.requests.every(([method,path]) => method === 'GET' && path.includes('/Accounts/')));
});

test('after-trial dry run, apply and retries use one dedicated paid service and never address the old SID', async () => {
  const {request, state} = previewSetup();
  const options = {preview:true,afterTrial:true,request};
  assert.equal((await setupVerify(trialEnv,{...options,dryRun:true})).serviceSid,null);
  assert.equal(state.mutations.length,0);
  const result = await setupVerify(trialEnv,options);
  assert.equal(result.serviceSid,paidSid);
  assert.equal(result.plan.length,4);
  assert.equal(state.services.filter(s => s.friendly_name === 'FORMAL Preview').length,1);
  assert.deepEqual((await setupVerify(trialEnv,options)).plan,[]);
  await assert.rejects(() => setupVerify({...trialEnv,TWILIO_PREVIEW_VERIFY_SERVICE_SID:paidSid},options), /already saved the paid preview SID/);
  await assert.rejects(() => setupVerify({...trialEnv,FORMAL_PREVIEW_VERIFY_TRIAL:'false'},options), /original trial SID/);
  const saved = {...trialEnv, TWILIO_PREVIEW_VERIFY_SERVICE_SID:paidSid, FORMAL_PREVIEW_VERIFY_TRIAL:'false'};
  assert.deepEqual(await setupVerify(saved,options),{serviceSid:paidSid,plan:[]});
  assert.equal(state.mutations.length,4);
  assert.ok(state.requests.every(([,path]) => !path.includes(trialEnv.TWILIO_PREVIEW_VERIFY_SERVICE_SID)
    && !path.includes(env.TWILIO_VERIFY_SERVICE_SID) && !/Messages|Verifications/.test(path)));
});

test('paid preview discovery isolates the FORMAL production service and never guesses between preview duplicates', async () => {
  const {request, state} = previewSetup();
  assert.equal((await setupVerify({...sandbox,TWILIO_PREVIEW_VERIFY_SERVICE_SID:undefined},{preview:true,request})).serviceSid,paidSid);
  assert.ok(state.requests.every(([,path]) => !path.includes('/Accounts/') && !path.includes(env.TWILIO_VERIFY_SERVICE_SID)));
  state.services.push({...state.services.at(-1),sid:'VA'+'6'.repeat(32)});
  const options = {preview:true,afterTrial:true,request};
  await assert.rejects(() => setupVerify(trialEnv,options),/Multiple FORMAL Preview/);
  const explicit = {...sandbox,TWILIO_PREVIEW_VERIFY_SERVICE_SID:paidSid,FORMAL_PREVIEW_VERIFY_TRIAL:'false'};
  assert.deepEqual((await setupVerify(explicit,options)).plan,[]);
  assert.equal(state.mutations.length,4);
});
