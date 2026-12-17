import {archiveWorks, desertOfferings} from '~/content/desert';
import {posts} from '~/content/editorial';
import {products} from '~/content/products';
import {projects} from '~/content/site';

export const siteOrigin = 'https://desertformal.com';
export const brandDescription = 'A sustainable design label by STRIKEOUT.';
export const shareLogo = siteOrigin + '/share-flower.png';

// Only canonical, public pages go into the sitemap. Data from the collections
// keeps it current without copying individual product and project slugs.
export const publicPages = new Map<string, string>([
  ['/home', 'FORMAL'],
  ['/gallery', 'Gallery — FORMAL'],
  ['/about', 'About — FORMAL'],
  ['/network', 'Network — FORMAL'],
  ['/network/archive', 'Archive — FORMAL'],
  ['/join', 'FORMAL text updates — Join'],
  ['/sms-privacy', 'FORMAL SMS privacy policy'],
  ['/sms-terms', 'FORMAL SMS terms'],
  ['/conamore', 'CONAMORE — FORMAL'],
]);
for (const item of products) publicPages.set('/products/' + item.slug, item.name + ' — FORMAL');
for (const work of archiveWorks) publicPages.set('/network/archive/' + work.id, work.title + ' — FORMAL');
for (const work of desertOfferings) {
  if (!publicPages.has('/network/archive/' + work.id)) publicPages.set('/network/formal/' + work.id, work.title + ' — FORMAL');
}
for (const post of posts) publicPages.set('/network/posts/' + post.id, post.title + ' — FORMAL');
for (const project of projects) publicPages.set('/network/projects/' + project.slug, project.title + ' — FORMAL');

export function publicPath(pathname: string) {
  const path = pathname.replace(/\/+$/, '');
  const archived = path.replace(/^\/network\/formal\//, '/network/archive/');
  return publicPages.has(archived) ? archived : path;
}
