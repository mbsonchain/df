import assert from 'node:assert/strict';

export function checkNetworkBackdrop(html, path) {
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
