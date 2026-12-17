import {useNonce} from '@shopify/hydrogen';
import {Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, type LoaderFunctionArgs} from 'react-router';
import {Shell} from '~/components/Shell';
import {DesertBackdropPreload, desertGoldPrint, hasDesertBackdrop, NetworkSheet} from '~/components/DesertBackdrop';
import primaryFlower from '~/assets/formal-primary-paper-flower.svg?url';
import skeletonStyles from '~/styles/skeleton.css?url';
import pagedContentStyles from '~/styles/paged-content.css?url';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import {siteForAccess} from '~/lib/regional-site';

export function loader({request}: LoaderFunctionArgs) {
  if (isCatalogEmbedPath(new URL(request.url).pathname)) return {siteId: null};
  return {siteId: siteForAccess(request.headers)};
}

// The document and route data contain the regional site selected for this request.
export function headers() {return {'Cache-Control': 'private, no-store'};}

export function links() {return [{rel: 'stylesheet', href: 'https://use.typekit.net/sji2png.css'}, {rel: 'stylesheet', href: skeletonStyles}, {rel: 'stylesheet', href: pagedContentStyles}];}

export function Layout({children}: {children?: React.ReactNode}) {
  const nonce = useNonce();
  const {pathname} = useLocation();
  const desert = hasDesertBackdrop(pathname);
  return (
    <html lang="en" className={desert ? 'network-canvas' : undefined}
      data-network-sheet={desert && !isCatalogEmbedPath(pathname) ? '' : undefined}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content={`width=device-width,initial-scale=1${desert ? ',viewport-fit=cover' : ''}`} />
        {desert && <>
          <style nonce={nonce}>{`html.network-canvas{--network-print:url(${desertGoldPrint})}html.network-canvas,html.network-canvas body{background-color:#c8985d}`}</style>
          <DesertBackdropPreload/>
        </>}
        <link rel="icon" type="image/png" sizes="64x64" href="/formal-paper-flower-64.png" />
        <link rel="icon" type="image/svg+xml" sizes="any" href={primaryFlower} />
        <Meta />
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
