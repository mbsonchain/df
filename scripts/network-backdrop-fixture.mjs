import assert from 'node:assert/strict';

export function checkNetworkBackdrop(html, path) {
  const hints = Array.from(html.matchAll(/<link\b[^>]*rel="preload"[^>]*as="image"[^>]*>/gi), match => match[0]);
  assert.match(html, /<html\b[^>]*class="network-canvas"/, path + ' paints the artwork on the document before hydration');
  for (const orientation of ['portrait', 'landscape']) {
    const hint = hints.find(tag => tag.includes('media="(orientation: ' + orientation + ')"'));
    assert.ok(hint, path + ' preloads the ' + orientation + ' artwork');
    const href = hint.match(/href="([^"]+)"/i)?.[1];
    assert.ok(href?.includes('formal-desert-camo-' + orientation), path);
  }
}
