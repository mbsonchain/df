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
  const picture = html.match(/<picture\b[^>]*class="desert-backdrop"[^>]*>(.*?)<\/picture>/s)?.[1];
  assert.ok(picture, path + ' serves the background before hydration');
  for (const orientation of ['portrait', 'landscape']) {
    const hint = hints.find(tag => tag.includes('media="(orientation: ' + orientation + ')"'));
    assert.ok(hint, path + ' preloads the ' + orientation + ' artwork');
    const href = hint.match(/href="([^"]+)"/i)?.[1];
    assert.ok(href?.includes('formal-desert-camo-' + orientation), path);
    assert.ok(picture.includes('="' + href + '"'), path + ' displays the preloaded artwork');
  }
}

for (const path of ['/', '/join', '/sms-terms', '/sms-privacy', '/network', '/embed/network', '/embed/network?view=formal']) {
  const response = await get(path);
  assert.equal(response.status, 200, path);
  const html = await response.text();
  if (['/join', '/sms-terms', '/sms-privacy'].includes(path)) {
    assert.ok(html.includes('href="mailto:mb@desertformal.com">mb@desertformal.com</a>'), path + ' links to FORMAL support');
    assert.ok(!html.includes('mb@strikeout.us'), path + ' omits the former contact');
  }
  if (path === '/') {
    const wordmark = html.match(/<a\b[^>]*aria-label="FORMAL — enter the gallery"[^>]*>/)?.[0] ?? '';
    assert.match(wordmark, /href="\/gallery"/);
    assert.doesNotMatch(html, /<a\b[^>]*href="\/sms-(?:privacy|terms)"/i);
  } else if (path === '/join') {
    for (const phrase of ['apply to the FORMAL collective', 'temporarily unavailable', 'href="/sms-privacy"', 'href="/sms-terms"', 'klaviyo-form-T9ERha']) {
      assert.ok(html.includes(phrase), phrase);
    }
  } else if (path === '/sms-terms') {
    assert.match(html, /private account setup link/);
    assert.match(html, /require a separate opt-in/);
    assert.match(html, /href="\/join"/);
  } else if (path.includes('network')) {
    checkNetworkBackdrop(html, path);
    assert.match(html, /carlosattempt2\.mp4/, path);
    assert.ok(html.includes(`src="${captionPath}"`), path);
    assert.match(html, /<a\b[^>]*\bhref="\/join"[^>]*>join<\/a>/i, path);
    const enter = html.match(/<a\b[^>]*>enter<\/a>/i)?.[0] ?? '';
    if (path.startsWith('/embed/')) {
      assert.match(enter, /href="\/network\?enter=1(?:&amp;next=%2Fnetwork%2Farchive)?"/, path);
      assert.match(enter, /target="_blank"/, path);
    } else {
      assert.match(enter, /href="\/network\/archive"/, path);
    }
  }
}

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

// Member rendering and static work navigation are covered by check-suite-integration.mjs.
for (const path of ['/network/archive', '/network/archive/ghost-town', '/network/archive/conamore', '/network/archive/missing-work']) {
  const response = await get(path);
  assert.equal(response.status, 302, path);
  const target = new URL(response.headers.get('Location'), 'https://desertformal.com');
  assert.equal(target.pathname, '/network');
  assert.equal(target.searchParams.get('enter'), '1');
  assert.equal(target.searchParams.get('next'), path);
  assert.match(response.headers.get('Cache-Control'), /no-store/);
}

for (const view of ['formal', 'desert']) {
  for (const id of ['note', 'amore-point', 'conamore-launch']) {
    const response = await get('/network/' + view + '/' + id);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get('Location'), '/network/archive');
  }
}
process.stdout.write('Public signup fallback, policies, entrance, captions and gated archive links passed.\n');
