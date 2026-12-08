// Exercise the built storefront as a signed-out visitor. No live services are called.
import assert from 'node:assert/strict';
import {InMemoryCache} from '@shopify/hydrogen';
import worker from '../dist/server/index.js';

const env = {
  SESSION_SECRET: 'offline-guest-network-check',
  PUBLIC_STORE_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_API_TOKEN: 'offline-network-check',
  PUBLIC_CHECKOUT_DOMAIN: 'example.myshopify.com',
  PUBLIC_STOREFRONT_ID: '1',
};

const originalCaches = globalThis.caches;
const originalFetch = globalThis.fetch;
globalThis.caches = {open: async () => new InMemoryCache()};
globalThis.fetch = () => { throw new Error('Public Network should render without an external request.'); };

async function visit(path) {
  const request = new Request(new URL(path, 'https://offline-network.invalid'), {
    headers: {'user-agent': 'Googlebot'},
  });
  const response = await worker.fetch(request, env, {waitUntil() {}});
  const body = await response.text();
  assert.match(response.headers.get('Cache-Control') || '', /no-store/, path);
  assert.doesNotMatch(body, /ghost-town-poster\.jpg|ghost-town-1080p|class="desert-feed"/, path);
  return {response, body};
}

try {
  for (const path of ['/network', '/network/', '/network?view=formal', '/network?view=desert', '/embed/network?view=formal']) {
    const {response, body} = await visit(path);
    assert.equal(response.status, 200, path);
    assert.match(body, /carlosattempt2\.mp4/, path);
    assert.match(body, />join<\//, path);
    assert.match(body, />enter<\//, path);
    assert.doesNotMatch(body, /class="view-toggle|find your desert|collection to be added/, path);
  }

  for (const path of ['/network/work/ghost-town', '/network/work/conamore']) {
    const {response} = await visit(path);
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get('Location'), 'https://offline-network.invalid');
    assert.equal(location.pathname, '/network');
    assert.equal(location.searchParams.get('enter'), '1');
    assert.equal(location.searchParams.get('next'), path);
  }

  for (const path of ['/network.data', '/network/work/ghost-town.data', '/network/work/conamore.data']) {
    await visit(path);
  }

  const aliases = [
    ['/network/formal/ghost-town', '/network/work/ghost-town'],
    ['/network/desert/conamore', '/network/work/conamore'],
    ['/network/formal/carlos', '/network'],
    ['/network/desert/photographs', '/network'],
    ['/network/posts/journal', '/network'],
    ['/network/projects/strikeout', '/network'],
  ];
  for (const [path, destination] of aliases) {
    const {response} = await visit(path);
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('location'), destination, path);
  }
  console.log('Network checks passed: public film, application and login actions, embedded entrance, private work routes, route data, and legacy links.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.caches = originalCaches;
}
