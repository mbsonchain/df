import {useEffect} from 'react';
import {useNonce} from '@shopify/hydrogen';
import {Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useRouteLoaderData, type LoaderFunctionArgs} from 'react-router';
import {pageDescription, publicPages, publicPath, siteOrigin, shareLogo} from '~/lib/public-pages';
import {Shell} from '~/components/Shell';
import {DesertBackdropPreload, desertGoldPrint, hasDesertBackdrop, NetworkSheet} from '~/components/DesertBackdrop';
import primaryFlower from '~/assets/formal-primary-paper-flower.svg?url';
import skeletonStyles from '~/styles/skeleton.css?url';
import pagedContentStyles from '~/styles/paged-content.css?url';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import {siteForAccess} from '~/lib/regional-site';

export function loader({request}: LoaderFunctionArgs) {
  if (isCatalogEmbedPath(new URL(request.url).pathname)) return {siteId: null, instagram: false};
  const ua = request.headers.get('user-agent') ?? '';
  const instagram = /\bInstagram[ \/]\d+/i.test(ua) && /\b(?:iPhone|iPad|iPod|Android)\b/i.test(ua);
  return {siteId: siteForAccess(request.headers), instagram};
}

// The document and route data contain the regional site selected for this request.
export function headers() {return {'Cache-Control': 'private, no-store'};}

export function links() {return [{rel: 'stylesheet', href: 'https://use.typekit.net/sji2png.css'}, {rel: 'stylesheet', href: skeletonStyles}, {rel: 'stylesheet', href: pagedContentStyles}];}

function PublicMetadata({pathname}: {pathname: string}) {
  const path = publicPath(pathname);
  const title = publicPages.get(path);
  if (!title) return null;
  const url = siteOrigin + path;
  const description = pageDescription(path);
  return <>
    <link rel="canonical" href={url} />
    {/* Join already supplies its own opt-in description through Meta. */}
    {path !== '/join' && <meta name="description" content={description} />}
    <meta property="og:site_name" content="FORMAL" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content={title} />
    <meta property="og:url" content={url} />
    <meta property="og:description" content={description} />
    <meta property="og:image" content={shareLogo} />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1600" />
    <meta property="og:image:height" content="1600" />
    <meta property="og:image:alt" content="FORMAL flower" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content={title} />
    <meta name="twitter:description" content={description} />
    <meta name="twitter:image" content={shareLogo} />
    <meta name="twitter:image:alt" content="FORMAL flower" />
  </>;
}

export function Layout({children}: {children?: React.ReactNode}) {
  const nonce = useNonce();
  const instagram = useRouteLoaderData<typeof loader>('root')?.instagram;
  const {pathname} = useLocation();
  const desert = hasDesertBackdrop(pathname);
  const embedded = isCatalogEmbedPath(pathname);
  // Page counting starts after hydration and never blocks the storefront.
  useEffect(() => {
    if (embedded || window.location.origin !== siteOrigin || document.getElementById('site-measurement')) return;
    const script = document.createElement('script');
    script.id = 'site-measurement';
    script.src = '/measurement.js?v=51dd18778e';
    script.dataset.measurementId = 'G-84RR94DTVG';
    script.dataset.host = 'desertformal.com';
    if (nonce) script.nonce = nonce;
    document.head.append(script);
  }, [embedded, nonce]);
  return (
    <html lang="en" className={desert ? 'network-canvas' : undefined}
      data-instagram={instagram ? '' : undefined}
      data-network-sheet={desert && !isCatalogEmbedPath(pathname) ? '' : undefined}>
      <head>
        <meta charSet="utf-8" />
        <meta name="google-site-verification" content="TdONHvGmMINRGcPfgjFHcx-5knmHEm8ysDIRjQBfUmQ" />
        <meta name="viewport" content={`width=device-width,initial-scale=1${desert ? ',viewport-fit=cover' : ''}`} />
        {desert && <>
          <style nonce={nonce}>{`html.network-canvas{--network-print:url(${desertGoldPrint})}html.network-canvas,html.network-canvas body{background-color:#c8985d}`}</style>
          <DesertBackdropPreload/>
        </>}
        <link rel="icon" type="image/png" sizes="64x64" href="/formal-paper-flower-64.png" />
        <link rel="icon" type="image/svg+xml" sizes="any" href={primaryFlower} />
        <Meta />
        <PublicMetadata pathname={pathname} />
        <Links />
      </head>
      <body>
        {desert ? <NetworkSheet>{children}</NetworkSheet> : children}
        <ScrollRestoration nonce={nonce} />
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

export default function App() {
  const {pathname} = useLocation();
  const {siteId} = useLoaderData<typeof loader>();
  if (isCatalogEmbedPath(pathname)) return <Outlet />;
  return <Shell accessSiteId={siteId}><Outlet /></Shell>;
}

export function ErrorBoundary() {
  return <p>This page is temporarily unavailable.</p>;
}
