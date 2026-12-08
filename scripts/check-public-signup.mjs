// Exercise the built public storefront without contacting Shopify or subscribing a number.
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

globalThis.caches = {open: async () => new InMemoryCache()};
globalThis.fetch = () => {throw new Error('Public pages must render without a provider request.');};

function get(path) {
  return worker.fetch(new Request('https://desertformal.com' + path, {headers: {'User-Agent': 'Googlebot'}}), env, {waitUntil() {}});
}

for (const path of ['/join', '/sms-terms', '/sms-privacy', '/network', '/embed/network?view=formal']) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  if (['/join', '/sms-terms', '/sms-privacy'].includes(path)) {
    assert.ok(html.includes('href="mailto:mb@desertformal.com">mb@desertformal.com</a>'), path + ' links to FORMAL support');
    assert.ok(!html.includes('mb@strikeout.us'), path + ' omits the former contact');
  }
  if (path === '/join') {
    for (const phrase of ['FORMAL text updates', 'mobile phone number', 'recurring promotional texts', 'Message frequency varies', 'STOP', 'HELP', 'href="/sms-privacy"', 'href="/sms-terms"', 'klaviyo-form-T9ERha']) {
      assert.ok(html.includes(phrase), phrase);
    }
  } else if (path === '/sms-terms') {
    assert.match(html, /private account setup link/);
    assert.match(html, /require a separate opt-in/);
    assert.match(html, /href="\/join"/);
  } else if (path.includes('network')) {
    for (const id of ['ghost-town', 'conamore', 'carlos']) assert.ok(html.includes('offering-' + id), path + ' retains ' + id);
    for (const id of ['note', 'amore-point', 'conamore-launch']) assert.ok(!html.includes('offering-' + id), path + ' omits ' + id);
  }
}

for (const view of ['formal', 'desert']) {
  for (const id of ['note', 'amore-point', 'conamore-launch']) {
    const response = await get('/network/' + view + '/' + id);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), '/network?view=formal');
  }
}
// An unrecognized slug falls through to Hydrogen's standard redirect lookup.
globalThis.fetch = async () => Response.json({data: {urlRedirects: {edges: [], nodes: []}}});
assert.equal((await get('/network/formal/missing-offering')).status, 404);
process.stdout.write('Public signup, SMS policies, active works, retired links, and embedded feed passed.\n');
