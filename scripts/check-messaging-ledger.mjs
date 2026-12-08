// Exercise transport outcomes and callback races that a live provider cannot
// reproduce reliably. No provider credentials or network access are used.
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {build} from 'esbuild';

const rows = new Map();
let revision = 0;
const keyOf = (namespace, key) => namespace + '/' + key;
const keyHash = data => createHash('sha256').update(data).digest('hex');
const fields = {
  async readField(_env, namespace, key) {
    return {namespace, key, value: null, digest: null, ...rows.get(keyOf(namespace, key))};
  },
  async writeFields(_env, updates) {
    if (updates.some(f => f.digest !== (rows.get(keyOf(f.namespace, f.key))?.digest ?? null))) return false;
    for (const field of updates) rows.set(keyOf(field.namespace, field.key), {...field, digest: String(++revision)});
    return true;
  },
  async listFieldPage(_env, namespace, after, first = 25) {
    const all = [...rows.values()].filter(r => r.namespace === namespace).reverse();
    const start = after ? all.findIndex(r => r.key === after) + 1 : 0;
    const items = all.slice(start, start + first);
    return {rows: items.map(r => ({key: r.key, cursor: r.key, value: r.value})),
      endCursor: items.at(-1)?.key, hasNextPage: start + items.length < all.length};
  },
  async readFieldValues(_env, ns, keys) { return keys.map(k => rows.get(keyOf(ns,k))?.value ?? null); },
  recordKey: keyHash,
};
let provider;
let posts = 0;
globalThis.formalLedgerTest = {fields, async send(env, input) { posts++; return provider(env, input); }};
const {outputFiles} = await build({entryPoints: ['app/lib/messaging-store.server.ts'], write: false, format: 'esm',
  platform: 'node', bundle: true, logLevel: 'silent', plugins: [{name: 'ledger-adapters', setup(build) {
    build.onResolve({filter: /^\.\/collective-shopify\.server$/}, () => ({path: 'fields', namespace: 'fixture'}));
    build.onResolve({filter: /^\.\/twilio\.server$/}, () => ({path: 'provider', namespace: 'fixture'}));
    build.onLoad({filter: /.*/, namespace: 'fixture'}, ({path}) => ({contents: path === 'fields'
      ? 'export const {readField,writeFields,listFieldPage,readFieldValues,recordKey}=globalThis.formalLedgerTest.fields;'
      : 'export const twilioConfiguration=()=>({sms:true,rcs:true}); export const sendTwilioMessage=(...args)=>globalThis.formalLedgerTest.send(...args);'}));
  }}]});
const ledger = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));
const env = {FORMAL_SMS_SENDING_COUNTRIES: 'US,CA'};
const phone = '+14155550124';
const sid = 'SM' + '1'.repeat(32);
const created = '2025-01-01T00:00:00.000Z';
const memberId = keyHash(phone);
const app = {id: memberId, phone, sms_consented_at: created, sms_consent_version:'v1',
  marketing_consented_at: created, marketing_consent_version:'v1', status: 'invited', created_at: created};
const issue = async noticeId => {
  const field = await fields.readField(env, 'sms_members', memberId);
  assert.equal(await fields.writeFields(env,[{...field, value:{...app,notice_id:noticeId}}]),true);
  return {key:noticeId,phone,body:'FORMAL: complete your invitation at https://example.invalid/secret',channel:'sms',purpose:'decision'};
};
try {
  const first = await issue('approval-first');
  provider = async (_, {deliveryId}) => {
    await ledger.recordTwilioStatus(env,{deliveryId,sid,status:'delivered',errorCode:null,channel:'sms'});
    return {state:'accepted',sid};
  };
  await Promise.all([ledger.dispatchMessage(env,first), ledger.dispatchMessage(env,first)]);
  const receipt = await ledger.dispatchMessage(env,first);
  assert.equal(receipt.status,'delivered');
  assert.equal(posts,1);
  assert.ok(!JSON.stringify([...rows.values()]).includes('example.invalid/secret'));

  const unavailable = await issue('approval-config');
  provider = () => ({state:'not-configured'});
  assert.equal((await ledger.dispatchMessage(env, unavailable)).status,'not-configured');
  provider = () => ({state:'accepted', sid});
  assert.equal((await ledger.dispatchMessage(env, unavailable)).status,'accepted');
  const uncertain = await issue('approval-lost-response');
  provider = () => ({state:'unknown'});
  const before = posts;
  await ledger.dispatchMessage(env, uncertain);
  assert.equal((await ledger.dispatchMessage(env, uncertain)).status,'unknown');
  assert.equal(posts, before + 1);

  const draft = await ledger.createCampaign(env,{id:randomUUID(),title:'Screening',body:'FORMAL: Friday at seven.\nReply STOP to opt out.',channel:'sms',audience:'all',staffId:'owner'});
  await ledger.sendCampaignBatch(env,draft.id,draft.revision);
  const old = await ledger.getCampaign(env,draft.id);
  assert.equal(old.recipients,1);
  assert.equal(old.phase,'dispatch');
  const stopped = {sid:'SM'+'2'.repeat(32),phone,body:'STOP',optOut:'STOP',channel:'sms'};
  await ledger.recordTwilioInbound(env,stopped);
  const beforeStop = posts;
  await ledger.sendCampaignBatch(env,old.id,old.revision);
  const page = await ledger.listCampaignDeliveries(env,draft.id);
  assert.deepEqual(page.rows.map(d => d.status),['suppressed']);
  assert.equal(posts,beforeStop);

  await ledger.recordTwilioInbound(env,{...stopped,sid:'SM'+'3'.repeat(32),optOut:'START',body:'START'});
  await ledger.recordTwilioInbound(env,stopped); // Duplicate old STOP must not suppress a second time.
  assert.equal((await fields.readField(env,'msg_consent',memberId)).value.blocked,false);
  assert.equal((await ledger.previewAudience(env,'all')).count,0); // START does not restore promotional consent.
  provider = () => ({state:'accepted',sid});
  const message = {...stopped,sid:'SM'+'4'.repeat(32),body:'When does the screening start?',optOut:null};
  await ledger.recordTwilioInbound(env,message);
  // Incoming message can land in the same millisecond as STOP/START. Use a
  // separate sender to make this reply independent of keyword ordering.
  const second = {...message,phone:'+14155550129',sid:'SM'+'5'.repeat(32)};
  await ledger.recordTwilioInbound(env,second);
  const reply = {sid:second.sid,requestId:randomUUID(),staffId:'owner',body:'FORMAL: doors open at seven.'};
  await ledger.replyToInbound(env,reply);
  await ledger.replyToInbound(env,reply);
  assert.equal(posts,beforeStop + 1);
  await assert.rejects(ledger.replyToInbound(env,{...reply,body:'FORMAL: a different answer'}),error => error.status === 409);
  const secondReply = {...reply,requestId:randomUUID(),body:'FORMAL: the entrance is on the left.'};
  await ledger.replyToInbound(env,secondReply);
  const inbox = await ledger.listInbox(env);
  assert.deepEqual(inbox.rows.find(r => r.sid === second.sid).replies.map(r => r.body),[reply.body,secondReply.body]);
  assert.equal(posts,beforeStop + 2);
  console.log('Messaging ledger race, retry, snapshot, STOP/START, and reply checks passed.');
} finally {
  delete globalThis.formalLedgerTest;
}
