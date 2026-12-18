import type {NetworkItem, Reading} from '~/content/network-files';
import type {SyntheticEvent} from 'react';
import flower from '~/assets/formal-primary-paper-flower.svg?url';

// Use the same versioned Oxygen deployment as the application bundle. The
// storefront's unversioned static file proxy drops image quality parameters.
const cdn = flower.startsWith('https://cdn.shopify.com/oxygen-v2/')
  ? new URL('../', flower).href : '';

function imageUrl(src: string, icon = false) {
  if (!cdn || !src.startsWith('/network-files/') || !src.endsWith('.webp')) return src;
  // The desk icons are at most 84 CSS pixels wide. All other views request
  // the source pixels, including the photos prepared ahead of a swipe.
  return cdn + src.slice(1) + (icon ? '?width=360&quality=90' : '?quality=100');
}

export function networkImage(src: string, icon = false) {
  const url = imageUrl(src, icon);
  if (url === src) return {src};
  return {
    src: url,
    onError({currentTarget}: SyntheticEvent<HTMLImageElement>) {
      if (currentTarget.getAttribute('src') === url) currentTarget.src = src;
    },
  };
}

export function pageImage(file: Reading, page: number) {
  return '/network-files/pages/' + file.pageFolder + '/' + page + '.svg';
}

// Warm the same URL the viewer will display. Let the browser reclaim the
// decoded frame rather than keeping a gallery of large bitmaps alive in JS.
export function prepareImage(src: string, priority: 'high' | 'low' = 'low') {
  const image = new Image();
  image.fetchPriority = priority;
  image.src = imageUrl(src);
  return image.decode().catch(() => {
    // A speculative request may have been discarded. The visible img retries.
  });
}

export function canPrefetch() {
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
  return !connection?.saveData;
}

export function prepareFile(file: NetworkItem) {
  if (!canPrefetch()) return;
  if (file.kind === 'picture' || file.kind === 'film') void prepareImage(file.src);
  if (file.kind === 'pdf') void prepareImage(pageImage(file, 1));
  if (file.kind === 'folder') {
    const first = file.files[0];
    if (first?.kind === 'picture') void prepareImage(first.src);
  }
}
