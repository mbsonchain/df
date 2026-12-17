import type {LoaderFunctionArgs} from 'react-router';
import {isPublicSite} from '~/lib/crawling';
import {siteOrigin, publicPages} from '~/lib/public-pages';

export function loader({request}: LoaderFunctionArgs) {
  if (!isPublicSite(request)) return new Response(null, {status: 404});
  const urls = Array.from(publicPages.keys(), path =>
    '<url><loc>' + siteOrigin + path.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</loc></url>',
  );
  return new Response([
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
  ].join('\n'), {headers: {
    'Content-Type': 'application/xml; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  }});
}
