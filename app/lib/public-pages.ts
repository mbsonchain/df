import {archiveWorks, desertOfferings} from '~/content/desert';
import {products} from '~/content/products';

export const siteOrigin = 'https://desertformal.com';
export function pageDescription(path: string) {
  if (path === '/network') return 'Enter the desert FORMAL network.';
  if (path === '/network/archive/ghost-town') return 'A short film by Matteo Alessandro Salvadei.';
  return 'A sustainable design label by STRIKEOUT.';
}
export const shareLogo = siteOrigin + '/share-flower.png';

// Only canonical, public pages go into the sitemap. Data from the collections
// keeps it current without copying individual product and project slugs.
export const publicPages = new Map<string, string>([
  ['/', 'FORMAL'],
  ['/gallery', 'Gallery - FORMAL'],
  ['/gallery/all', 'Gallery - FORMAL'],
  ['/about', 'About - FORMAL'],
  ['/network', 'Network - FORMAL'],
  ['/network/archive', 'Archive - FORMAL'],
  ['/network/archive/all', 'Archive - FORMAL'],
  ['/join', 'Join - FORMAL'],
  ['/sms-privacy', 'SMS Privacy Policy - FORMAL'],
  ['/sms-terms', 'SMS Terms - FORMAL'],
  ['/conamore', 'CONAMORE - FORMAL'],
]);
for (const item of products) publicPages.set('/products/' + item.slug, item.name + ' - FORMAL');
const workNames = new Map([
  ['ghost-town', 'GHOST TOWN'],
  ['conamore', 'CONAMORE'],
  ['carlos', 'Carlos'],
]);
for (const work of archiveWorks) publicPages.set('/network/archive/' + work.id, (workNames.get(work.id) ?? work.title) + ' - FORMAL');
for (const work of desertOfferings) {
  if (!publicPages.has('/network/archive/' + work.id)) publicPages.set('/network/formal/' + work.id, (workNames.get(work.id) ?? work.title) + ' - FORMAL');
}

export function publicPath(pathname: string) {
  const path = pathname.replace(/\/+$/, '');
  if (!path || path === '/home') return '/';
  const archived = path.replace(/^\/network\/formal\//, '/network/archive/');
  return publicPages.has(archived) ? archived : path;
}

// Use the same title for the browser tab and the public link preview.
export function pageMeta({location}: {location: {pathname: string}}) {
  return [{title: publicPages.get(publicPath(location.pathname)) ?? 'FORMAL'}];
}
