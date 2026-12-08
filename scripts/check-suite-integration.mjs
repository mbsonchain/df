// Run after npm run build. All provider requests are intercepted in this process.
import assert from 'node:assert/strict';
import {createHash, createHmac, generateKeyPairSync, randomUUID, sign} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {InMemoryCache} from '@shopify/hydrogen';
import {checkNetworkBackdrop} from './network-backdrop-fixture.mjs';
import {checkOnboardingCopy} from './suite-onboarding-fixture.mjs';
import {verificationProvider, checkNativeIdentity, checkPreviewTrialOwner} from './suite-native-fixture.mjs';

const origin = 'https://desertformal.com';
const clerkHost = 'suite-clerk.example.invalid';
const owner = {id: 'user_suite_owner', email: 'owner@example.invalid', twoFactorEnabled: true};
const similarUser = {id: 'user_suite_owner_alt', phone: '+12025550186', twoFactorEnabled: true};
const staff = {id: 'user_suite_staff', phone: '+12025550180'};
const applicant = {id: 'user_suite_applicant', phone: '+12025550181'};
const subscriber = {id: 'user_suite_subscriber', phone: '+14165550182'};
const accountSid = `AC${'1'.repeat(32)}`;
const serviceSid = `MG${'2'.repeat(32)}`;
const env = {
  FORMAL_SITE_ORIGIN: origin, FORMAL_STAFF_USER_IDS: staff.id,
  FORMAL_SHOPIFY_SHOP: 'formal-fixture.myshopify.com', FORMAL_SHOPIFY_CLIENT_ID: 'test-app',
  FORMAL_SHOPIFY_CLIENT_SECRET: 'test-app-secret', SESSION_SECRET: 'suite-local-session-fixture',
  PUBLIC_STORE_DOMAIN: 'formal-fixture.myshopify.com', PUBLIC_STOREFRONT_API_TOKEN: 'offline',
  PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_live_' + Buffer.from(clerkHost + '$').toString('base64url'),
  CLERK_SECRET_KEY: 'sk_test_local_suite_fixture',
  FORMAL_TWILIO_LIVE_SENDS: 'true', TWILIO_ACCOUNT_SID: accountSid, TWILIO_AUTH_TOKEN: '0'.repeat(32), TWILIO_MESSAGING_SERVICE_SID: serviceSid,
  FORMAL_SMS_SENDING_COUNTRIES: 'US,CA',
};
const {publicKey, privateKey} = generateKeyPairSync('rsa', {modulusLength: 2048});
const fieldKey = phone => createHash('sha256').update(phone).digest('hex');
const installationId = 'gid://shopify/AppInstallation/42';
const fields = new Map();
const outgoing = [];
const verify = verificationProvider(accountSid);
const unexpected = [];
let revision = 0;
let accountType = 'Full';
let loseMessageResponse = false;

function jwt(user, claims = {}) {
  const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const header = {alg: 'RS256', typ: 'JWT', kid: 'suite', cat: 'cl_B7d4PD111AAA'};
  const payload = {sub: user.id, azp: origin, sid: `sess_${user.id}`, iss: `https://${clerkHost}`, iat: now, nbf: now - 1, exp: now + 120, ...claims};
  const input = `${encode(header)}.${encode(payload)}`;
  return input + '.' + sign('sha256', Buffer.from(input), privateKey).toString('base64url');
}

function shopifyGraphQL({query, variables}) {
  if (query.includes('query MessagingValues')) {
    const values = Object.fromEntries(Object.entries(variables).filter(([key]) => /^k\d+$/.test(key)).map(([key, value]) => [
      'v' + key.slice(1), fields.get(`${variables.ns}/${value}`) ?? null,
    ]));
    return Response.json({data: {currentAppInstallation: values}});
  }
  if (query.includes('metafieldsSet(')) {
    const writes = variables.metafields;
    assert.ok(writes.length && writes.length <= 25);
    for (const w of writes) assert.equal(w.ownerId, installationId);
    const stale = writes.some(w => w.compareDigest !== (fields.get(`${w.namespace}/${w.key}`)?.compareDigest ?? null));
    if (!stale) for (const w of writes) {
      fields.set(`${w.namespace}/${w.key}`, {namespace: w.namespace, key: w.key, value: w.value, compareDigest: String(++revision)});
    }
    return Response.json({data: {metafieldsSet: {userErrors: stale ? [{code: 'STALE_OBJECT'}] : []}}});
  }
  if (query.includes('metafields(')) {
    const all = [...fields.values()].filter(f => f.namespace === variables.namespace).reverse();
    const start = variables.after ? all.findIndex(f => f.key === variables.after) + 1 : 0;
    const edges = all.slice(start, start + (variables.first ?? 50)).map(node => ({cursor: node.key, node}));
    return Response.json({data: {currentAppInstallation: {id: installationId, metafields: {edges, pageInfo: {
      hasNextPage: start + edges.length < all.length, endCursor: edges.at(-1)?.cursor ?? null,
    }}}}});
  }
  assert.match(query, /metafield\(/);
  const field = fields.get(`${variables.namespace}/${variables.key}`);
  return Response.json({data: {currentAppInstallation: {id: installationId, metafield: field ?? null}}});
}

const responses = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.hostname === 'verify.twilio.com') return verify.handle(request);
  if (url.hostname === env.FORMAL_SHOPIFY_SHOP && url.pathname === '/admin/oauth/access_token') {
    return Response.json({access_token: 'fixture-only', expires_in: 86000});
  }
  if (url.hostname === env.FORMAL_SHOPIFY_SHOP && url.pathname.endsWith('/graphql.json')) {
    return shopifyGraphQL(await request.json());
  }
  if (url.hostname === 'api.clerk.com' && url.pathname === '/v1/jwks') {
    return Response.json({keys: [{...publicKey.export({format: 'jwk'}), alg: 'RS256', kid: 'suite', use: 'sig'}]});
  }
  if (url.hostname === 'api.clerk.com' && url.pathname.startsWith('/v1/users/')) {
    const user = [staff, applicant, subscriber, owner, similarUser].find(person => url.pathname === '/v1/users/' + person.id);
    assert.ok(user);
    const status = user.unverified ? 'unverified' : 'verified';
    const phone = {object: 'phone_number', id: 'phone', phone_number: user.phone, linked_to: [], verification: {status, strategy: 'phone_code'}};
    const email = {object: 'email_address', id: 'email', email_address: user.email, linked_to: [], verification: {status, strategy: 'email_code'}};
    return Response.json({object: 'user', id: user.id, two_factor_enabled: Boolean(user.twoFactorEnabled),
      primary_phone_number_id: user.phone ? phone.id : null, phone_numbers: user.phone ? [phone] : [],
      primary_email_address_id: user.email ? email.id : null, email_addresses: user.email ? [email] : [],
    });
  }
  if (url.hostname === 'api.twilio.com' && url.pathname === `/2010-04-01/Accounts/${accountSid}.json`) {
    return Response.json({sid: accountSid, type: accountType, status: 'active', auth_token: 'do-not-serialize-fixture'});
  }
  if (url.hostname === 'messaging.twilio.com' && url.pathname === `/v1/Services/${serviceSid}`) {
    return Response.json({sid: serviceSid, account_sid: accountSid, inbound_request_url: origin + '/api/twilio/inbound', inbound_method: 'POST', use_inbound_webhook_on_number: false});
  }
  if (url.hostname === 'api.twilio.com' && url.pathname === `/2010-04-01/Accounts/${accountSid}/Messages.json`) {
    const params = new URLSearchParams(await request.text());
    assert.equal(params.get('MessagingServiceSid'), serviceSid);
    const sid = `SM${String(outgoing.length + 1).padStart(32, '0')}`;
    outgoing.push({params, sid});
    if (loseMessageResponse) throw new Error('Simulated lost provider response');
    return Response.json({account_sid: accountSid, sid, status: 'queued'}, {status: 201});
  }
  unexpected.push(url.origin + url.pathname);
  throw new Error('Unmocked test request: ' + url.origin + url.pathname);
};

const originalFetch = globalThis.fetch;
const originalCaches = globalThis.caches;
try {
  globalThis.fetch = responses;
  globalThis.caches = {open: async () => new InMemoryCache()};
  const {default: worker} = await import('../dist/server/index.js');
  const siteRequest = (path, {user, form, json, headers = {}, method, requestEnv = env, claims} = {}) => {
    const body = form ? new URLSearchParams(form) : json ? JSON.stringify(json) : undefined;
    return worker.fetch(new Request(new URL(path, origin), {
      method: method ?? (body ? 'POST' : 'GET'), body,
      headers: {'user-agent': 'Googlebot', ...(body ? {origin} : {}), ...(json ? {'content-type': 'application/json'} : {}),
        ...(user ? {authorization: 'Bearer ' + jwt(user, claims)} : {}), ...headers},
    }), requestEnv, {waitUntil() {}});
  };
  const apply = (person, marketing, extra = {}, requestEnv = env) => siteRequest(new URL('/api/collective/apply', requestEnv.FORMAL_SITE_ORIGIN), {
    requestEnv, headers: {origin: requestEnv.FORMAL_SITE_ORIGIN, 'oxygen-buyer-ip': '192.0.2.' + Number(person.phone.slice(-2))}, json: {
    phone: person.phone, applicationSmsConsent: true, consentVersion: 'collective-application-v2-2026-12-08',
    marketing, ...(marketing ? {marketingConsentVersion: 'formal-promotional-v1-2026-12-08'} : {}), ...extra,
  }});
  const member = person => {
    const field = [...fields.values()].find(f => f.namespace.endsWith('_sms_members') && f.key === fieldKey(person.phone));
    assert.ok(field, 'Missing roster member');
    return JSON.parse(field.value);
  };
  const review = (intent, user = staff) => {
    const row = member(applicant);
    return siteRequest('/admin/collective', {user, form: {intent, id: row.id, revision: String(row.revision)}});
  };
  const assertGated = async (path, user, options = {}) => {
    const response = await siteRequest(path, {user, ...options});
    assert.ok([302, 303, 401, 403].includes(response.status), `Expected a gated route for ${path}. Received ${response.status}`);
    assert.match(response.headers.get('cache-control') ?? '', /no-store/);
  };
  const ownerEnv = {...env, FORMAL_OWNER_USER_ID: owner.id};
  const withMfa = {requestEnv: ownerEnv, claims: {fva: [3, 0]}};
  for (const path of ['/admin/collective', '/admin/messaging', '/admin/onboarding', '/admin/messaging-connection', '/network/archive/ghost-town']) {
    assert.equal((await siteRequest(path, {...withMfa, user: owner})).status, 200, `The configured owner should open ${path} without a roster entry`);
    await assertGated(path, owner, {requestEnv: {...ownerEnv, FORMAL_STAFF_USER_IDS: owner.id}, claims: {fva: [0, -1]}});
    await assertGated(path, similarUser, withMfa);
  }
  await assertGated('/admin/messaging', owner, {requestEnv: ownerEnv});
  const enroll = await siteRequest('/network?enter=1&next=/admin/messaging', {user: owner, requestEnv: ownerEnv});
  assert.equal(enroll.status, 200);
  assert.match(await enroll.text(), /secure your owner account/i);
  owner.twoFactorEnabled = false;
  await assertGated('/admin/messaging', owner, withMfa);
  owner.twoFactorEnabled = true;
  owner.unverified = true;
  await assertGated('/admin/messaging', owner, withMfa);
  owner.unverified = false;
  assert.equal(fields.size, 0, 'Owner access must not create membership or messaging consent');
  const entrance = await siteRequest('/network');
  assert.equal(entrance.status, 200);
  assert.match(await entrance.text(), /Carlos/i);
  const captions = await siteRequest('/captions/carlos-en.vtt');
  assert.equal(captions.status, 200);
  assert.match(await captions.text(), /carlos: and maybe we call that love/);
  await assertGated('/admin/messaging');
  await assertGated('/admin/messaging-connection');
  await assertGated('/network/archive/ghost-town');
  await assertGated('/network/formal/ghost-town');
  assert.equal((await apply(applicant, false, {applicationSmsConsent: false})).status, 422);
  assert.equal((await apply(subscriber, true, {marketingConsentVersion: 'outdated'})).status, 422);
  assert.equal((await apply(applicant, false, {phone: '555-0181'})).status, 422);
  assert.equal((await apply(applicant, false, {phone: '+44 7700 900123'})).status, 422);
  assert.equal(fields.size, 0);
  assert.equal((await apply(applicant, false, {phone: '(202) 555-0181'})).status, 204);
  assert.equal(outgoing.length, 0, 'Application-only consent does not trigger a marketing confirmation');
  const optIn = () => apply(subscriber, true, {phone: '1 416 555 0182'});
  const optIns = await Promise.all([optIn(), optIn()]);
  assert.deepEqual(optIns.map(r => r.status), [204, 204]);
  assert.equal(outgoing.length, 1, 'Concurrent signups confirm the newly bound consent only once');
  const confirmation = "FORMAL: You're subscribed to recurring FORMAL announcements. Frequency varies. Msg & data rates may apply. Reply HELP for help or STOP to opt out.";
  assert.equal(outgoing[0].params.get('Body'), confirmation);
  assert.equal(outgoing[0].params.get('To'), subscriber.phone);
  assert.equal(member(applicant).status, 'pending');
  assert.ok(!member(applicant).marketing_consented_at);
  assert.ok(member(subscriber).marketing_consented_at);
  await assertGated('/network/archive/ghost-town', applicant);
  await assertGated('/admin/messaging', applicant);
  assert.equal((await review('approve', applicant)).status, 403);
  assert.equal(outgoing.length, 1);

  const approved = await review('approve');
  assert.equal(approved.status, 200);
  assert.equal(member(applicant).status, 'invited');
  assert.equal(outgoing.length, 2, 'Approval dispatches one SMS');
  const invite = outgoing.at(-1).params;
  assert.equal(invite.get('To'), applicant.phone);
  const claimUrl = new URL(invite.get('Body').match(/https?:\/\/[^\s]+/)?.[0]);
  assert.equal(claimUrl.origin, origin);
  assert.equal(claimUrl.pathname, '/network/activate');
  const received = await siteRequest(claimUrl);
  assert.equal(received.status, 302);
  const cookie = received.headers.getSetCookie()[0].split(';')[0];
  const mismatched = await siteRequest('/network/activate/complete', {method: 'POST', user: subscriber, headers: {origin, cookie}});
  assert.ok(mismatched.status === 403 || new URL(mismatched.headers.get('Location') ?? '/', origin).pathname === '/network/activate');
  assert.equal(member(applicant).status, 'invited');
  assert.equal((await siteRequest('/network/activate/complete', {method: 'POST', user: applicant, headers: {origin, cookie}})).status, 303);
  await assertGated('/network/archive', applicant, {requestEnv: {...env, FORMAL_OWNER_USER_ID: applicant.id}});
  const memberPage = path => siteRequest(path, {user: applicant});
  const archive = await memberPage('/network/archive');
  assert.equal(archive.status, 200);
  const archiveMarkup = await archive.text();
  checkNetworkBackdrop(archiveMarkup, '/network/archive');
  const cards = [...archiveMarkup.matchAll(/<article\b[^>]*\bid="offering-([^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(cards, ['ghost-town'], 'only the first work occupies the initial archive');
  assert.match(archiveMarkup, /href="[^"]*\?work=conamore"/, 'the next work is reachable without JavaScript');
  for (const slug of ['ghost-town', 'conamore']) {
    const path = '/network/archive/' + slug;
    const work = await memberPage(path);
    assert.equal(work.status, 200, path);
    const html = await work.text();
    checkNetworkBackdrop(html, path);
    assert.match(html, /work-title/);
    const backLink = html.match(/<a\b[^>]*class="desert-back"[^>]*>/)?.[0] ?? '';
    const backHref = backLink.match(/href="([^"]+)"/)?.[1];
    assert.equal(backHref, `/network/archive?work=${slug}#offering-${slug}`, path);
    const legacy = await memberPage('/network/formal/' + slug);
    assert.equal(legacy.status, 302);
    assert.equal(legacy.headers.get('Location'), path);
    const backUrl = new URL(backHref, origin);
    const selected = await memberPage(backUrl.pathname + backUrl.search);
    assert.equal(selected.status, 200);
    const selectedFeed = await selected.text();
    assert.equal((selectedFeed.match(/<article\b[^>]*\bid="offering-/g) ?? []).length, 1);
    assert.ok(selectedFeed.includes('id="' + backUrl.hash.slice(1) + '"'), 'the selected card exists before hydration');
    assert.ok(selectedFeed.includes('href="' + path + '"'), 'the selected card opens the full work');
    if (slug === 'ghost-town') {
      assert.match(html, /src="https:\/\/media\.strikeout\.us\/films\/ghost-town[^"]*\.mp4"/, path);
    } else {
      assert.match(html, /href="https:\/\/www\.visitconamore\.com\/"/, path);
    }
  }
  assert.ok(!JSON.stringify(member(applicant)).includes(claimUrl.searchParams.get('claim')));
  assert.equal((await review('revoke')).status, 200);
  await assertGated('/network/archive/ghost-town', applicant);

  const id = randomUUID();
  const draft = {intent: 'create', id, title: 'AW27 screening', text: 'The screening is Friday.', audience: 'all', channel: 'sms'};
  const admin = (form, options = {}) => siteRequest('/admin/messaging', {user: staff, form, ...options});
  const campaign = target => {
    const item = [...fields.values()].map(field => JSON.parse(field.value)).find(record => record.id === target && record.title);
    assert.ok(item, 'Campaign persisted');
    return item;
  };
  assert.equal((await admin(draft, {headers: {origin: 'https://other.invalid'}})).status, 403);
  assert.equal((await admin(draft)).status, 303);
  const getCampaign = () => siteRequest(`/admin/messaging?view=campaign&id=${id}`, {user: staff});
  assert.match(await (await getCampaign()).text(), /AW27 screening/);
  const initialRevision = campaign(id).revision;
  const update = {...draft, intent: 'update', revision: String(initialRevision), text: 'Doors at seven.'};
  assert.equal((await admin(update)).status, 303);
  assert.equal((await admin(update)).status, 409);
  const send = {intent: 'send', id, revision: String(campaign(id).revision), confirm: 'yes'};
  assert.equal((await admin({...send, confirm: ''})).status, 400);
  assert.equal((await admin({...send, revision: String(initialRevision)})).status, 409);
  assert.equal((await admin(send, {user: subscriber})).status, 403);
  assert.equal(outgoing.length, 2);
  assert.equal((await admin(send)).status, 200);
  assert.equal(outgoing.length, 2, 'Committing the audience must not send yet');
  assert.equal((await admin({...send, revision: String(campaign(id).revision)})).status, 200);
  assert.equal(outgoing.length, 3);
  const last = outgoing.at(-1);
  assert.equal(last.params.get('To'), subscriber.phone);
  assert.match(last.params.get('Body'), /FORMAL: Doors at seven[.]\nReply STOP to opt out[.]/);
  await admin(send);
  assert.equal(outgoing.length, 3, 'Replaying a submitted campaign must not send a duplicate');

  function callback(path, form, token = env.TWILIO_AUTH_TOKEN) {
    const url = new URL(path, origin).href;
    const data = Object.keys(form).sort().reduce((s, name) => s + name + form[name], url);
    const signature = createHmac('sha1', token).update(data).digest('base64');
    return siteRequest(url, {form, headers: {'x-twilio-signature': signature}});
  }
  const receipt = {AccountSid: accountSid, MessageSid: last.sid, MessagingServiceSid: serviceSid, MessageStatus: 'delivered'};
  const statusUrl = last.params.get('StatusCallback');
  assert.equal((await callback(statusUrl, receipt, 'wrong')).status, 403);
  assert.equal((await callback(statusUrl, receipt)).status, 204);
  assert.equal((await callback(statusUrl, {...receipt, MessageStatus: 'queued'})).status, 204);
  const statuses = [...fields.values()].map(field => JSON.parse(field.value)).filter(value => value.sid === last.sid);
  assert.ok(statuses.some(value => value.status === 'delivered'), 'A delayed queued callback must not overwrite delivered');
  const question = {AccountSid: accountSid, From: subscriber.phone, To: '+12025550183', MessageSid: 'SM' + '4'.repeat(32),
    MessagingServiceSid: serviceSid, Body: 'Where is the screening?'};
  assert.equal((await callback('/api/twilio/inbound', question)).status, 200);
  const reply = {intent: 'reply', sid: question.MessageSid, requestId: randomUUID(), text: 'At the venue in your invitation.'};
  assert.equal((await admin(reply)).status, 200);
  await admin(reply);
  assert.equal(outgoing.length, 4, 'A reply submitted twice must send one SMS');
  assert.equal(outgoing.at(-1).params.get('To'), subscriber.phone);
  const stop = {AccountSid: accountSid, From: subscriber.phone, To: '+12025550183', MessageSid: 'SM' + '3'.repeat(32),
    MessagingServiceSid: serviceSid, Body: 'STOP', OptOutType: 'STOP'};
  assert.equal((await callback('/api/twilio/inbound', stop, 'wrong')).status, 403);
  assert.equal((await callback('/api/twilio/inbound', stop)).status, 200);
  assert.equal((await callback('/api/twilio/inbound', stop)).status, 200);
  assert.match(await (await siteRequest('/admin/messaging?view=inbox', {user: staff})).text(), /STOP/);
  const nextId = randomUUID();
  assert.equal((await admin({...draft, id: nextId})).status, 303);

  const savedApproval = await checkOnboardingCopy({siteRequest, apply, member, fields, outgoing, staff, applicant, env, origin, assertGated});
  const sentBeforeTrial = outgoing.length;
  accountType = 'Trial';
  const trialEnv = {...env};
  const checked = await siteRequest('/admin/messaging-connection', {user: staff, form: {}, requestEnv: trialEnv});
  assert.equal(checked.status, 200);
  const connectionMarkup = await checked.text();
  assert.match(connectionMarkup, /trial/i);
  assert.ok(!connectionMarkup.includes('do-not-serialize-fixture'));
  const trialPerson = {phone: '+12025550184'};
  assert.equal((await apply(trialPerson, false)).status, 204);
  const trialRow = member(trialPerson);
  const approvedOnTrial = await siteRequest('/admin/collective', {user: staff, requestEnv: trialEnv,
    form: {intent: 'approve', id: trialRow.id, revision: String(trialRow.revision)}});
  assert.equal(approvedOnTrial.status, 200);
  assert.equal(outgoing.length, sentBeforeTrial, 'Approval on a Trial account must never POST a custom invitation to Twilio');
  assert.equal(member(trialPerson).notice_delivery, 'not-configured');
  const savedNotice = member(trialPerson).notice_id;
  accountType = 'Full';
  const retryApproval = (requestEnv = trialEnv) => siteRequest('/admin/collective', {user: staff, requestEnv,
    form: {intent: 'retry-notice', id: trialRow.id, revision: String(member(trialPerson).revision)}});
  const sendsPaused = {...trialEnv, FORMAL_TWILIO_LIVE_SENDS: undefined};
  assert.equal((await retryApproval(sendsPaused)).status, 200);
  assert.equal(member(trialPerson).notice_id, savedNotice);
  assert.equal(member(trialPerson).notice_delivery, 'not-configured');
  assert.equal(outgoing.length, sentBeforeTrial, 'An upgraded account still requires the live-send flag');
  const editor = await siteRequest('/admin/onboarding', {user: staff, requestEnv: sendsPaused});
  assert.equal(editor.status, 200);
  assert.ok((await editor.text()).includes(savedApproval), 'Custom copy must survive the account transition');
  assert.equal((await admin({...send, id: nextId, revision: String(campaign(nextId).revision)})).status, 200);
  assert.equal(campaign(nextId).state, 'complete');
  assert.equal(campaign(nextId).recipients, 0, 'The saved campaign excludes the opted-out subscriber and application-only contacts after upgrade');
  assert.equal(outgoing.length, sentBeforeTrial);
  assert.equal((await retryApproval()).status, 200);
  assert.equal(outgoing.length, sentBeforeTrial + 1, 'Upgrading after a blocked trial submission can safely send the original notice');
  assert.ok(outgoing.at(-1).params.get('Body').includes(savedApproval));
  assert.equal((await retryApproval()).status, 200);
  assert.equal(outgoing.length, sentBeforeTrial + 1, 'Retrying the queued invitation must never send a duplicate');
  await checkNativeIdentity({siteRequest, env, verify, apply, member, outgoing});
  const beforeEnrollmentChecks = outgoing.length;
  assert.equal((await optIn()).status, 204);
  const start = {...stop, Body: 'START', OptOutType: 'START', MessageSid: 'SM' + '6'.repeat(32)};
  assert.equal((await callback('/api/twilio/inbound', start)).status, 200);
  assert.equal((await apply(subscriber, false)).status, 204);
  assert.equal(outgoing.length, beforeEnrollmentChecks, 'STOP blocks signup and START alone grants no marketing consent');
  assert.equal((await optIn()).status, 204);
  assert.equal((await optIn()).status, 204);
  assert.equal(outgoing.length, beforeEnrollmentChecks + 1, 'Fresh explicit consent after START confirms once');
  assert.equal(outgoing.at(-1).params.get('Body'), confirmation);

  const pausedContact = {phone: '+12025550173'};
  const trialContact = {phone: '+12025550174'};
  const previewContact = {phone: '+12025550175'};
  const beforePaused = outgoing.length;
  assert.equal((await apply(pausedContact, true, {}, sendsPaused)).status, 204);
  assert.equal((await apply(previewContact, true, {}, {...env, FORMAL_SITE_ORIGIN: 'https://network-preview.o2.myshopify.dev'})).status, 204);
  accountType = 'Trial';
  assert.equal((await apply(trialContact, true, {}, {...env})).status, 204);
  accountType = 'Full';
  assert.equal((await apply(pausedContact, true)).status, 204);
  assert.equal((await apply(trialContact, true)).status, 204);
  assert.equal(outgoing.length, beforePaused, 'Preview, paused and trial signups never trigger a later enrollment blast');

  const failedContact = {phone: '+12025550176'};
  loseMessageResponse = true;
  const savedApplication = await apply(failedContact, true);
  loseMessageResponse = false;
  assert.equal(savedApplication.status, 204);
  assert.equal(await savedApplication.text(), '');
  assert.ok(member(failedContact).marketing_consented_at);
  assert.equal((await apply(failedContact, true)).status, 204);
  assert.equal(outgoing.length, beforePaused + 1, 'An uncertain provider result cannot be retried by the public form');
  const receipts = [...fields.values()].filter(f => f.namespace.endsWith('_msg_direct')).map(f => JSON.parse(f.value));
  assert.ok(receipts.some(r => r.purpose === 'enrollment' && r.phone === failedContact.phone && r.channel === 'sms' && r.status === 'unknown'));
  const activity = await siteRequest('/admin/messaging?view=activity', {user: staff});
  assert.ok((await activity.text()).includes('announcement opt-in'));
  // Pass the private-preview build separately. A standard build intentionally refuses trial owner codes.
  if (process.argv[2]) {
    const {default: previewWorker} = await import(pathToFileURL(process.argv[2]));
    await checkPreviewTrialOwner({worker: previewWorker, env, fields});
  }
  assert.deepEqual(unexpected, []);
  console.log('Offline suite integration passed.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCaches;
}
