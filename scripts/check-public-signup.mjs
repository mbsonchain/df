// Exercise the built public storefront without contacting Shopify or subscribing a number.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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

const captionPath = '/captions/carlos-en.vtt?v=4';

function get(path) {
  return worker.fetch(new Request('https://desertformal.com' + path, {headers: {'User-Agent': 'Googlebot'}}), env, {waitUntil() {}});
}

function checkNetworkBackdrop(html, path) {
  const hints = Array.from(html.matchAll(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/gi), match => match[0]);
  assert.match(html, /<html\b[^>]*class="network-canvas"/, path + ' paints the artwork on the document before hydration');
  assert.match(html, /<div\b[^>]*class="network-scenery"/, path + ' includes the print layer before hydration');
  const print = html.match(/--network-print:url\((https:\/\/desertformal\.com\/formal-street-vegetato-repeat\.svg)\)/)?.[1];
  assert.ok(print, path + ' paints the Street Vegetato print');
  assert.ok(hints.some(tag => tag.includes('href="' + print + '"')), path + ' preloads the displayed print');
}

for (const [from, to] of [['/', '/home'], ['/network/quick-entry', '/network/landing']]) {
  const response = await get(from + '?ref=test');
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), to + '?ref=test');
}

for (const path of ['/home', '/join', '/sms-terms', '/sms-privacy', '/network', '/embed/network', '/embed/network?view=formal']) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  if (['/join', '/sms-terms', '/sms-privacy'].includes(path)) {
    assert.ok(html.includes('href="mailto:mb@desertformal.com">mb@desertformal.com</a>'), path + ' links to FORMAL support');
    assert.ok(!html.includes('mb@strikeout.us'), path + ' omits the former contact');
  }
  if (path === '/home') {
    const wordmark = html.match(/<a\b[^>]*aria-label="FORMAL — enter the gallery"[^>]*>/)?.[0] ?? '';
    assert.match(wordmark, /href="\/gallery"/);
    assert.doesNotMatch(html, /<a\b[^>]*href="\/sms-(?:privacy|terms)"/i);
  } else if (path === '/join') {
    for (const phrase of ['FORMAL text updates', 'mobile phone number', 'recurring promotional texts', 'Message frequency varies', 'STOP', 'HELP', 'href="/sms-privacy"', 'href="/sms-terms"', 'klaviyo-form-T9ERha']) {
      assert.ok(html.includes(phrase), phrase);
    }
  } else if (path === '/sms-terms') {
    assert.match(html, /private account setup link/);
    assert.match(html, /require a separate opt-in/);
    assert.match(html, /href="\/join"/);
  } else if (path.includes('network')) {
    checkNetworkBackdrop(html, path);
    assert.match(html, /src="https:\/\/cdn\.shopify\.com\/videos\/c\/o\/v\/[a-f0-9]+\.mp4"/, path);
    assert.ok(html.includes(`src="${captionPath}"`), path);
    assert.doesNotMatch(html, /<a\b[^>]*>(?:join|enter)<\/a>/i, path + ' reserves entry links for the end card');
    const shortcut = html.match(/<a\b[^>]*aria-label="FORMAL Network login"[^>]*>\s*<img[^>]+>/i)?.[0];
    if (path === '/network') {
      assert.match(shortcut ?? '', /href="\/network\/landing"/);
      const home = html.match(/<a\b[^>]*aria-label="Home"[^>]*>\s*<img[^>]+>/i)?.[0] ?? '';
      assert.match(home, /href="\/home"/);
      assert.match(home, /formal-network-heart-flower/);
      assert.match(shortcut, /formal-network-heart-flower/);
    } else {
      assert.equal(shortcut, undefined, 'the archive shortcut belongs in the storefront footer');
    }
  }
}

const quickEntry = await get('/network/landing');
assert.equal(quickEntry.status, 200);
const login = await quickEntry.text();
checkNetworkBackdrop(login, '/network/landing');
assert.match(login, /<form\b[^>]*method="post"[^>]*>/i);
assert.match(login, /<input\b[^>]*name="username"/);
assert.doesNotMatch(login, /<input\b[^>]*type="password"|<video\b|\.myshopify\.dev\/owner/);

function submitShortcut(username, path = '/network/landing') {
  const request = new Request('https://desertformal.com' + path, {
    method: 'POST', headers: {'User-Agent': 'Googlebot'}, body: new URLSearchParams({username}),
  });
  return worker.fetch(request, env, {waitUntil() {}});
}
const legacySubmission = await submitShortcut('unknown', '/network/quick-entry');
assert.equal(legacySubmission.status, 308);
assert.equal(legacySubmission.headers.get('Location'), '/network/landing');
const accepted = await submitShortcut('formal1727');
assert.equal(accepted.status, 303);
assert.equal(accepted.headers.get('Location'), '/network/archive');
assert.equal(accepted.headers.get('Set-Cookie'), null);
const unrecognized = await submitShortcut('unknown');
assert.equal(unrecognized.status, 422);
assert.equal(unrecognized.headers.get('Location'), null);
assert.match(await unrecognized.text(), /check your username\./);

const captions = await get(captionPath);
assert.equal(captions.status, 200);
assert.match(captions.headers.get('Content-Type') || '', /^text\/vtt\b/);
const captionText = await captions.text();
assert.equal(captionText, await readFile(new URL('../public/captions/carlos-en.vtt', import.meta.url), 'utf8'));
for (const cue of captionText.trim().split(/\r?\n\r?\n/).slice(1)) {
  const lines = cue.split(/\r?\n/);
  assert.equal(lines.length, 2, 'Each timed cue displays one line');
  assert.match(lines[1], /^(?:carlos|FORMAL): \S/);
  assert.equal(lines[1], lines[1].toLowerCase().replace(/\bformal\b/g, 'FORMAL'), 'Only FORMAL is capitalized');
  assert.ok(lines[1].length <= 37, 'Caption fits the inline player on a phone');
}

const workIds = ['conamore', 'ghost-town'];
const archive = await get('/network/archive');
assert.equal(archive.status, 200);
const feed = await archive.text();
checkNetworkBackdrop(feed, '/network/archive');
const cards = Array.from(feed.matchAll(/<article\b[^>]*\bid="offering-([^"]+)"/g), match => match[1]);
assert.deepEqual(cards, ['ghost-town'], 'only the first work occupies the initial archive');
assert.match(feed, /href="[^"]*\?work=conamore"/, 'the next work is reachable without JavaScript');
for (const id of workIds) {
  const path = '/network/archive/' + id;
  const detail = await get(path);
  assert.equal(detail.status, 200, path);
  const html = await detail.text();
  checkNetworkBackdrop(html, path);
  const backLink = html.match(/<a\b[^>]*class="desert-back"[^>]*>/)?.[0] ?? '';
  const backHref = backLink.match(/href="([^"]+)"/)?.[1];
  assert.equal(backHref, `/network/archive?work=${id}#offering-${id}`, path);
  const legacy = await get('/network/formal/' + id);
  assert.equal(legacy.status, 200);
  assert.ok((await legacy.text()).includes(`href="${backHref}"`), 'the legacy detail returns to the same card');
  const backUrl = new URL(backHref, 'https://desertformal.com');
  const selected = await get(backUrl.pathname + backUrl.search);
  assert.equal(selected.status, 200);
  const selectedFeed = await selected.text();
  assert.equal((selectedFeed.match(/<article\b[^>]*\bid="offering-/g) || []).length, 1);
  assert.ok(selectedFeed.includes(`id="${backUrl.hash.slice(1)}"`), 'return anchor exists before hydration');
  assert.ok(selectedFeed.includes(`href="${path}"`), path);
  if (id === 'ghost-town') {
    assert.ok(html.includes('href="https://www.strikeout.us/ghosts"'));
    assert.match(html, /src="https:\/\/media\.strikeout\.us\/films\/ghost-town[^"]*\.mp4"/, path);
  } else {
    assert.match(html, /href="https:\/\/www\.visitconamore\.com\/home"/, path);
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
assert.equal((await get('/network/archive/missing-work')).status, 404);
process.stdout.write('Public signup, SMS policies, direct archive entry, works, and legacy links passed.\n');
