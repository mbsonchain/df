import {lazy, Suspense} from 'react';
import {clerkFrontendOrigin} from '~/lib/collective-auth.server';
import {useNonce} from '@shopify/hydrogen';
import {Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, type LoaderFunctionArgs} from 'react-router';
import {Shell} from '~/components/Shell';
import {DesertBackdropPreload, hasDesertBackdrop, NetworkViewportAnchor} from '~/components/DesertBackdrop';
import skeletonStyles from '~/styles/skeleton.css?url';
import pagedContentStyles from '~/styles/paged-content.css?url';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import {siteForAccess} from '~/lib/regional-site';

const CollectiveIdentityProvider = lazy(async () => ({
  default: (await import('~/components/CollectiveLogin')).CollectiveIdentityProvider,
}));

export function loader({request, context}: LoaderFunctionArgs) {
  return {
    siteId: isCatalogEmbedPath(new URL(request.url).pathname) ? null : siteForAccess(request.headers),
    clerkPublishableKey: clerkFrontendOrigin(context.env) ? context.env.PUBLIC_CLERK_PUBLISHABLE_KEY : null,
  };
}

// The document and route data contain the regional site selected for this request.
export function headers() {return {'Cache-Control': 'private, no-store'};}

export function links() {return [{rel: 'stylesheet', href: 'https://use.typekit.net/sji2png.css'}, {rel: 'stylesheet', href: skeletonStyles}, {rel: 'stylesheet', href: pagedContentStyles}];}

export function Layout({children}: {children?: React.ReactNode}) {
  const nonce = useNonce();
  const {pathname, key} = useLocation();
  const desert = hasDesertBackdrop(pathname);
  const entrance = /^\/network\/?$/.test(pathname) || isCatalogEmbedPath(pathname);
  return (
    <html lang="en" className={desert ? 'network-canvas' : undefined}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content={`width=device-width,initial-scale=1${desert ? ',viewport-fit=cover' : ''}`} />
        {desert && <DesertBackdropPreload/>}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration nonce={nonce} />
        {entrance && <NetworkViewportAnchor navigationKey={key}/>}
        <Scripts nonce={nonce} />
      </body>
    </html>
  );
}

export default function App() {
  const {pathname} = useLocation();
  const {siteId, clerkPublishableKey} = useLoaderData<typeof loader>();
  if (isCatalogEmbedPath(pathname)) return <Outlet />;
  const usesCollectiveAccount = /^\/network(?:\/|$)/.test(pathname) || /^\/admin\/(?:collective|messaging|messaging-connection|onboarding)\/?$/.test(pathname);
  return <Shell accessSiteId={siteId}>
    {usesCollectiveAccount && clerkPublishableKey
      ? <Suspense fallback={null}><CollectiveIdentityProvider publishableKey={clerkPublishableKey}><Outlet /></CollectiveIdentityProvider></Suspense>
      : <Outlet />}
  </Shell>;
}

export function ErrorBoundary() {
  return <p>This page is temporarily unavailable.</p>;
}
