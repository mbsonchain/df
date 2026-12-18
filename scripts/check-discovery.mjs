// Exercise public metadata against the built storefront without making network calls.
import assert from 'node:assert/strict';
import {InMemoryCache} from '@shopify/hydrogen';
import worker from '../dist/server/index.js';

const env = {
  SESSION_SECRET: 'offline-test',
  PUBLIC_STORE_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_API_TOKEN: 'offline-test',
  PUBLIC_CHECKOUT_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_ID: '1',
};

globalThis.caches = {open: async () => new InMemoryCache()};
globalThis.fetch = () => {throw new Error('Public metadata should not require any network requests.');};

const origin = 'https://desertformal.com';
const get = url => worker.fetch(new Request(url, {headers: {'User-Agent': 'Googlebot'}}), env, {waitUntil() {}});
const rules = await (await get(origin + '/robots.txt')).text();
assert.ok(rules.includes('Sitemap: ' + origin + '/sitemap.xml'));
const map = await get(origin + '/sitemap.xml');
assert.equal(map.status, 200);
assert.match(map.headers.get('Content-Type'), /xml/);
const urls = [...(await map.text()).matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1]);
assert.equal(urls.length, new Set(urls).size);
for (const path of ['/', '/gallery', '/gallery/all', '/network', '/network/archive', '/network/archive/all', '/network/archive/ghost-town', '/products/formal-jacket']) {
  assert.ok(urls.includes(origin + path), path);
}
for (const base of ['/gallery', '/network/archive']) {
  for (const [view, target] of [['single', base], ['all', base + '/all']]) {
    const old = await get(origin + base + '?view=' + view + '&ref=bookmark');
    assert.equal(old.status, 302);
    assert.equal(old.headers.get('Location'), target + '?ref=bookmark');
    const html = await (await get(origin + target)).text();
    const toggle = html.match(/<nav class="view-toggle [^>]+>(.*?)<\/nav>/s)?.[1];
    assert.ok(toggle, target);
    const links = [...toggle.matchAll(/<a [^>]*href="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(links, [base, view === 'all' ? base : base + '/all', base + '/all'], target);
  }
}
for (const path of ['/home', '/cart', '/network/landing', '/network/quick-entry', '/embed/network', '/network/formal/ghost-town']) {
  assert.ok(!urls.includes(origin + path), path);
}
for (const path of [
  '/network/posts/open-country', '/network/posts/in-the-studio', '/network/posts/moving-image',
  '/network/projects/strikeout', '/network/projects/dopo', '/network/projects/new-hollywood',
]) {
  assert.ok(!urls.includes(origin + path), path);
  for (const suffix of ['', '/?ref=bookmark']) {
    const retired = await get(origin + path + suffix);
    assert.equal(retired.status, 410, path);
    assert.match(retired.headers.get('X-Robots-Tag'), /noindex/);
    assert.equal(await retired.text(), 'Gone');
  }
}
const descriptions = new Map([
  [origin + '/network', 'Enter the desert FORMAL network.'],
  [origin + '/network/archive/ghost-town', 'A short film by Matteo Alessandro Salvadei.'],
]);
const aliases = [
  ['/home', '/'], ['/home/?ref=bookmark', '/'], ['/?ref=campaign', '/'],
  ['/network/formal/ghost-town', '/network/archive/ghost-town'],
];
for (const [requested, url] of [
  ...urls.map(url => [url, url]),
  ...aliases.map(([path, canonical]) => [origin + path, origin + canonical]),
]) {
  const response = await get(requested);
  assert.equal(response.status, 200, url);
  assert.equal(response.headers.get('X-Robots-Tag'), 'index, follow', url);
  const head = (await response.text()).split('</head>')[0];
  assert.ok(head.includes('rel="canonical" href="' + url + '"'), url);
  assert.equal(head.match(/name="description"/g)?.length, 1, url);
  assert.ok(head.includes('property="og:image" content="' + origin + '/share-flower.png"'), url);
  const description = descriptions.get(url) ?? 'A sustainable design label by STRIKEOUT.';
  if (url !== origin + '/join') assert.ok(head.includes('name="description" content="' + description + '"'), requested);
  assert.ok(head.includes('property="og:url" content="' + url + '"'), requested);
  assert.ok(head.includes('property="og:description" content="' + description + '"'), requested);
  assert.ok(head.includes('name="twitter:description" content="' + description + '"'), requested);
  assert.ok(head.includes('name="twitter:image" content="' + origin + '/share-flower.png"'), url);
  const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
  if (url === origin + '/') assert.equal(title, 'FORMAL');
  else assert.match(title, / - FORMAL$/, url);
  assert.ok(head.includes('property="og:title" content="' + title + '"'), url);
}
for (const url of ['/network/landing', '/embed/network', '/cart']) {
  const response = await get(origin + url);
  assert.match(response.headers.get('X-Robots-Tag'), /noindex/);
}
const preview = await get('https://preview.example.org/');
assert.match(preview.headers.get('X-Robots-Tag'), /noindex/);
console.log('Verified ' + urls.length + ' canonical pages, live route metadata, sharing, and utility paths.');
