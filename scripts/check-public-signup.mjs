// Exercise the built public pages with simulated configuration and no provider calls.
import assert from 'node:assert/strict';
import {InMemoryCache} from '@shopify/hydrogen';
import worker from '../dist/server/index.js';

const env = {
  SESSION_SECRET: 'public-signup-offline-test',
  PUBLIC_STORE_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_API_TOKEN: 'offline-storefront-test',
  PUBLIC_CHECKOUT_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_ID: '1',
};

const roster = {
  FORMAL_SHOPIFY_CLIENT_ID: 'offline-roster',
  FORMAL_SHOPIFY_CLIENT_SECRET: 'offline-private-value',
};

globalThis.caches = {open: async () => new InMemoryCache()};
globalThis.fetch = () => {throw new Error('Public pages must render without a provider request.');};

async function page(path, overrides = {}) {
  const request = new Request('https://formal-preview.example' + path, {headers: {'User-Agent': 'Googlebot'}});
  const response = await worker.fetch(request, {...env, ...overrides}, {waitUntil() {}});
  assert.equal(response.status, 200, path);
  if (path === '/join') assert.match(response.headers.get('Cache-Control') || '', /no-store/);
  const html = await response.text();
  assert.ok(!html.includes(roster.FORMAL_SHOPIFY_CLIENT_SECRET));
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function input(html, name) {
  return [...html.matchAll(/<input\b[^>]*>/gi)].map(match => match[0])
    .find(tag => tag.includes('name="' + name + '"'));
}

function assertInformation(html) {
  for (const phrase of ['FORMAL collective', 'private account setup link by text', 'STOP', 'HELP',
    'href="mailto:mb@strikeout.us"', 'href="/sms-privacy"', 'href="/sms-terms"']) {
    assert.ok(html.includes(phrase), phrase);
  }
  assert.match(html, /message frequency varies/i);
  assert.match(html, /message and data rates may apply/i);
}

const closed = await page('/join');
assertInformation(closed);
assert.match(closed, /applications are temporarily unavailable/);
assert.ok(!input(closed, 'phone'));

const form = await page('/join', {...roster, PUBLIC_KLAVIYO_TEST_LIST_ID: 'QA0123'});
assertInformation(form);
assert.match(form, /<form[^>]*action="\/api\/collective\/apply"/);
assert.match(input(form, 'phone') || '', /type="tel"/);
for (const name of ['phone', 'applicationSmsConsent']) assert.match(input(form, name) || '', /\brequired\b/);
assert.match(input(form, 'applicationSmsConsent') || '', /type="checkbox"/);
assert.match(input(form, 'promotional') || '', /type="checkbox"/);
assert.doesNotMatch(input(form, 'applicationSmsConsent'), /\bchecked\b/);
assert.doesNotMatch(input(form, 'promotional'), /\brequired\b|\bchecked\b/);
assert.doesNotMatch(form, /type="email"|type="password"|klaviyo-form-T9ERha/);
assert.match(form, /recurring promotional texts/i);

// A preview with no isolated test list can collect an application but cannot solicit marketing consent.
const applicationOnly = await page('/join', roster);
assert.ok(input(applicationOnly, 'phone'));
assert.ok(input(applicationOnly, 'applicationSmsConsent'));
assert.ok(!input(applicationOnly, 'promotional'));

const terms = await page('/sms-terms');
for (const phrase of ['private account setup link', 'promotional texts', 'href="/join"', 'STOP', 'HELP']) assert.ok(terms.includes(phrase), phrase);
const privacy = await page('/sms-privacy');
for (const phrase of ['Shopify', 'Klaviyo', 'Clerk', 'consent records']) assert.ok(privacy.includes(phrase), phrase);
process.stdout.write('Public application disclosure, independent consent, unavailable roster, preview isolation and SMS policies passed.\n');
