import type {NetworkItem, Reading} from '~/content/network-files';
import type {SyntheticEvent} from 'react';
import flower from '~/assets/formal-primary-paper-flower.svg?url';

// Use the same versioned Oxygen deployment as the application bundle. The
// storefront's unversioned static file proxy drops image quality parameters.
const cdn = flower.startsWith('https://cdn.shopify.com/oxygen-v2/')
  ? new URL('../', flower).href : '';

function imageUrl(src: string, size: 'icon' | 'preview' | 'full') {
  if (!cdn || !src.startsWith('/network-files/')) return src;
  // The storefront may briefly serve a cached 404 for a newly published
  // reader page. Pin these vectors to the same deployment as the viewer.
  if (src.startsWith('/network-files/pages/') && src.endsWith('.svg')) return cdn + src.slice(1);
  if (!src.endsWith('.webp')) return src;
  const dark = src === '/network-files/speranza.webp';
  if (size === 'icon') {
    // The grid tops out at 84 CSS pixels. Allow for 3x screens and wide crops.
    const width = src.endsWith('/facce.webp') || src.endsWith('/camporella-boardwalk.webp') ? 360 : 256;
    return cdn + src.slice(1) + '?width=' + width + '&quality=' + (dark ? 100 : 90);
  }
  // Keep the original shadow detail in Speranza, even during preview.
  const query = size === 'preview' && !dark ? '?width=720&quality=85' : '?quality=100';
  return cdn + src.slice(1) + query;
}

export function networkImage(src: string, icon = false) {
  const url = imageUrl(src, icon ? 'icon' : 'full');
  if (url === src) return {src};
  return {
    src: url,
    onError({currentTarget}: SyntheticEvent<HTMLImageElement>) {
      if (currentTarget.getAttribute('src') === url) {
        currentTarget.src = src.endsWith('.svg') ? src + '?fallback=1' : src;
      }
    },
  };
}

export function pageImage(file: Reading, page: number) {
  return '/network-files/pages/' + file.pageFolder + '/' + page + '.svg';
}

export function previewUrl(src: string) {
  return imageUrl(src, 'preview');
}

// Give Safari small, discardable hints. Never hold a full camera frame in
// memory for a photo the visitor might not open.
export function warmPreview(src: string) {
  const hint = new Image();
  hint.fetchPriority = 'low';
  hint.decoding = 'async';
  hint.onload = () => { void hint.decode?.().catch(() => {}); };
  hint.src = previewUrl(src);
  return () => {if (!hint.complete) hint.removeAttribute('src');};
}

export function canPrefetch() {
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean; effectiveType?: string}}).connection;
  return !connection?.saveData && !connection?.effectiveType?.includes('2g');
}

export function prepareFile(file: NetworkItem) {
  if (!canPrefetch()) return;
  if (file.kind === 'picture' || file.kind === 'film') warmPreview(file.src);
  if (file.kind === 'pdf') warmPreview(pageImage(file, 1));
  if (file.kind === 'folder') {
    const first = file.files[0];
    if (first?.kind === 'picture') warmPreview(first.src);
  }
}
