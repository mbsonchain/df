// Exercise the real Shopify metafield adapter against an in-memory compare-and-set
// service. No network, installation, phone number, or Twilio account is required.
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {setImmediate as yieldTask} from 'node:timers/promises';

async function bundle(preview, development = false) {
  const built = await build({entryPoints: ['app/lib/trial-owner-attempts.server.ts'],
    bundle: true, format: 'esm', platform: 'browser', write: false, logLevel: 'silent',
    define: {'import.meta.env.DEV': String(development), 'import.meta.env.VITE_FORMAL_PREVIEW': JSON.stringify(String(preview))}});
  return import('data:text/javascript;base64,' + Buffer.from(built.outputFiles[0].text).toString('base64'));
}

const production = await bundle(false);
const development = await bundle(true, true);
const trial = await bundle(true);
const origin = 'https://owner-preview.o2.myshopify.dev';
const request = (url = origin, originHeader = new URL(url).origin, method = 'POST') =>
  new Request(new URL('/owner', url), {method, headers: {Origin: originHeader}});
const env = {FORMAL_VERIFY_PREVIEW_ORIGIN: origin, FORMAL_SITE_ORIGIN: origin, FORMAL_PREVIEW_VERIFY_TRIAL: 'true',
  FORMAL_SHOPIFY_SHOP:'formal-fixture.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID:'test-app', FORMAL_SHOPIFY_CLIENT_SECRET:'fixture'};
const savedFetch = globalThis.fetch, savedNow = Date.now;
const fields = new Map(), ns = 'formal_preview_trial_owner_attempts';
let revision = 0, calls = 0, stale = 0, offline = false;
const startTime = savedNow();
let time = startTime;
globalThis.fetch = async (input, init) => {
  calls++;
  if (offline) throw new Error('offline');
  const url = new URL(input);
  assert.equal(url.host, env.FORMAL_SHOPIFY_SHOP);
  if (url.pathname === '/admin/oauth/access_token') return Response.json({access_token:'fixture-token',expires_in:86400});
  assert.equal(url.pathname, '/admin/api/2026-10/graphql.json');
  const {query, variables} = JSON.parse(init.body);
  if (query.startsWith('query CollectiveField')) {
    assert.equal(variables.namespace, ns);
    const field = fields.get(variables.key) ?? null;
    await yieldTask();
    return Response.json({data:{currentAppInstallation:{id:'installation',metafield:field}}});
  }
  assert.ok(query.includes('metafieldsSet('));
  const [write] = variables.metafields;
  assert.equal(write.namespace, ns);
  assert.ok(['start','check'].includes(write.key));
  const timestamps = JSON.parse(write.value);
  assert.ok(Array.isArray(timestamps) && timestamps.every(Number.isSafeInteger));
  if (write.compareDigest !== (fields.get(write.key)?.compareDigest ?? null)) {
    stale++;
    return Response.json({data:{metafieldsSet:{userErrors:[{code:'STALE_OBJECT'}]}}});
  }
  fields.set(write.key,{compareDigest:String(++revision),value:write.value});
  return Response.json({data:{metafieldsSet:{userErrors:[]}}});
};
try {
  Date.now = () => time;
  const call = (action='start') => trial.reserveTrialOwnerAttempt(env,request(),action);
  for (const [service, cfg, req] of [
    [production,env,request()], [development,env,request()], [trial,{...env,FORMAL_PREVIEW_VERIFY_TRIAL:''},request()],
    [trial,{...env,FORMAL_SHOPIFY_CLIENT_SECRET:''},request()],
    [trial,env,request('https://another-preview.o2.myshopify.dev')], [trial,env,request(origin,'https://desertformal.com')],
    [trial,env,request(origin,origin,'GET')], [trial,{...env,FORMAL_SITE_ORIGIN:'https://desertformal.com'},request()],
    ...['https://desertformal.com','https://myshopify.dev','https://maliciousmyshopify.dev','https://trial.hydrogen.shop.attacker.invalid',
      'https://trial.hydrogen.shop:9090','http://trial.hydrogen.shop'].map(url => [trial,{...env,FORMAL_SITE_ORIGIN:url,FORMAL_VERIFY_PREVIEW_ORIGIN:url},request(url)]),
  ]) assert.equal(await service.reserveTrialOwnerAttempt(cfg,req,'start'),'unavailable');
  assert.equal(calls,0);
  const hydrogen = 'https://formal-trial.hydrogen.shop';
  assert.ok(trial.isPrivateTrialOwnerPreview({...env,FORMAL_SITE_ORIGIN:hydrogen,FORMAL_VERIFY_PREVIEW_ORIGIN:hydrogen},hydrogen));
  async function burst(action,size,allowed) {
    const results = await Promise.all(Array.from({length:size},()=>call(action)));
    assert.equal(results.filter(r=>r==='ok').length,allowed);
    assert.ok(results.every(r=>r==='ok'||r==='limited'));
  }
  await burst('start',24,3);
  assert.ok(stale>0,'Concurrent callers must exercise compareDigest conflicts');
  await burst('check',24,5);
  time += 599_999;
  assert.equal(await call(),'limited');
  assert.equal(await call('check'),'limited');
  time++;
  await burst('start',12,3);
  await burst('check',12,5);
  time += 600_000;
  await burst('start',12,2);
  time = startTime + 86_399_999;
  assert.equal(await call(),'limited');
  time++;
  await burst('start',12,3);
  fields.set('start',{compareDigest:'corrupt-digest',value:'{}'});
  assert.equal(await call(),'unavailable');
  offline = true;
  assert.equal(await call('check'),'unavailable');
  console.log('Private trial owner limits, atomic concurrent reservations, rolling windows, and isolation checks passed.');
} finally {
  Date.now=savedNow;
  globalThis.fetch=savedFetch;
}
