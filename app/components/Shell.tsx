import {useEffect, useMemo, useState} from 'react';
import {Link, NavLink, useLocation, useRouteLoaderData, useSearchParams} from 'react-router';
import type {loader as productLoader} from '~/routes/products.$slug';
import {locations, clockLocations, clockLocationsByTime, type ClockLocation, type RegionalSite, type SiteId} from '~/content/site';
import {galleryViews, galleryViewLinks, viewIndex} from '~/content/views';
import {homeOnly} from '~/lib/launch';
import {FormalText} from './FormalText';
import {ViewToggle} from './ViewToggle';
import {hasDesertBackdrop} from './DesertBackdrop';
import {PagedContent} from './PagedContent';
import {RegionalSites} from './RegionalSites';
import secondaryFlower from '~/assets/formal-network-heart-flower.svg?url';
import primaryFlower from '~/assets/formal-primary-paper-flower.svg?url';

function EntryLink({to, children}: {to:string; children:React.ReactNode}) {
  const {pathname} = useLocation();
  return homeOnly
    ? <span className="locked-entry" role="link" aria-disabled="true">{children}</span>
    : <NavLink to={to} className={({isActive}) => isActive || (to === '/gallery' && pathname.startsWith('/products/')) ? 'active' : undefined}>{children}</NavLink>;
}

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now;
}
const formats = new Map<string, Intl.DateTimeFormat>(clockLocations.map(place => [place.zone, new Intl.DateTimeFormat('en-GB', {timeZone:place.zone, hour:'2-digit', minute:'2-digit', second:'2-digit', hour12:false})]));
function timeAt(now: Date | null, zone: ClockLocation['zone']) {
  return now ? formats.get(zone)!.format(now) : '--:--:--';
}
function WorldClocks({activeId}: {activeId: SiteId | null}) {
  const now = useClock();
  const clockMinute = now ? Math.floor(now.getTime() / 60_000) : null;
  const orderedLocations = useMemo(() => clockMinute === null
    ? clockLocations
    : clockLocationsByTime(new Date(clockMinute * 60_000)), [clockMinute]);
  return <div className="world-clock">
    <div className="clock-track">{[0,1].map(copy => <div className="clock-run" key={copy} aria-hidden={copy === 1}>
      {orderedLocations.map(place => <span key={place.id} className="city-clock" aria-current={place.id === activeId ? 'location' : undefined}>
        <span>{`${place.name}, `}<span className="clock-code">{place.code}</span></span>
        <time>{timeAt(now,place.zone)}</time>
      </span>)}
    </div>)}</div>
  </div>;
}
function LocalClock({site}: {site: RegionalSite | undefined}) {
  const now = useClock();
  if (!site) return null;
  return <div className="local-clock">
    <span className="local-brand"><FormalText>{site.brand}</FormalText></span>
    <div><span className="location-name">{site.name}</span><time>{timeAt(now,site.zone)}</time></div>
  </div>;
}
export function Shell({children, accessSiteId}: {children: React.ReactNode; accessSiteId: SiteId | null}) {
  const [browserSiteId, setBrowserSiteId] = useState<SiteId | null>(null);
  useEffect(() => {
    if (accessSiteId) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // Visits already located by Oxygen don't need the time-zone coordinate table.
    import('~/lib/regional-site').then(
      ({siteForTimeZone}) => setBrowserSiteId(siteForTimeZone(zone) ?? 'conamore'),
      () => setBrowserSiteId('conamore'),
    );
  }, [accessSiteId]);
  const activeId = accessSiteId ?? browserSiteId;
  const site = locations.find(place => place.id === activeId);
  const {pathname} = useLocation();
  const productData = useRouteLoaderData<typeof productLoader>('routes/products.$slug');
  const [params] = useSearchParams();
  const galleryPage = /^\/gallery\/?$/.test(pathname);
  const archiveIndex = /^\/network\/archive\/?$/.test(pathname);
  function archiveView(view: 'single' | 'all') {
    const search = new URLSearchParams(params);
    search.set('view', view);
    return pathname + '?' + search;
  }
  const desert = hasDesertBackdrop(pathname);
  const networkArchive = pathname === '/network/archive' || pathname.startsWith('/network/archive/');
  const home = pathname === '/' || /^\/home\/?$/.test(pathname);
  const productPage = pathname.startsWith('/products/');
  const networkEntrance = /^\/network\/?$/.test(pathname);
  const aboutPage = /^\/about\/?$/.test(pathname);
  const fixedPage = home || aboutPage || productPage;
  const networkLanding = /^\/network\/landing\/?$/.test(pathname);
  const needsPager = !fixedPage && !galleryPage && !networkEntrance && !networkArchive && !networkLanding;
  const network = pathname.startsWith('/network') || pathname === '/website';
  const gallery = galleryPage || pathname.startsWith('/products');
  return <div className={`site-shell${desert ? ' has-desert-backdrop' : ''}${networkArchive ? ' is-desert-archive' : ''} ${home ? 'is-home' : 'is-inside'} ${fixedPage ? 'is-fixed-page' : ''} ${network ? 'is-network' : gallery ? 'is-gallery' : ''}`}>
    <a href="#main" className="skip-link">Skip to content</a>
    <WorldClocks activeId={activeId}/>
    <header className="site-header compact-header">
      <nav className="nav-left" aria-label="Gallery and information"><EntryLink to="/gallery">gallery</EntryLink><EntryLink to="/about">about</EntryLink></nav>
      <div className="flower-center">
        <Link className="flower-switch" to="/" aria-label="Home">
          <img src={desert ? secondaryFlower : primaryFlower} alt="FORMAL flower" width="110" height="110"/>
        </Link>
      </div>
      <nav className="nav-right" aria-label="Network and store"><EntryLink to="/network">network</EntryLink><EntryLink to="/cart">store</EntryLink></nav>
    </header>
    <main id="main" tabIndex={-1}>
      {needsPager ? <PagedContent key={pathname}>{children}</PagedContent> : children}
    </main>
    <footer className="site-footer">
      <LocalClock site={site}/>
      {networkEntrance && <Link className="edition-flower network-footer-flower" aria-label="FORMAL Network login" to="/network/landing">
        <img src={secondaryFlower} width="24" height="24" alt=""/>
      </Link>}
      {home && <RegionalSites activeId={activeId}/>}
      {productPage && (
        <Link
          className="product-option product-gallery-back"
          to={productData?.galleryHref ?? '/gallery'}
          aria-label="Back to gallery"
        >
          <span aria-hidden="true">←</span>
        </Link>
      )}
      {(aboutPage || /^\/cart\/?$/.test(pathname)) && <p className="about-footer-copyright">© {new Date().getUTCFullYear()} <FormalText>FORMAL</FormalText></p>}
      {archiveIndex && <ViewToggle section="network" labels={galleryViews}
        links={[archiveView('single'), archiveView('all')]}
        active={params.get('view') === 'all' ? 1 : 0}/>}
      {galleryPage && <ViewToggle section="gallery" labels={galleryViews} links={galleryViewLinks} active={viewIndex('gallery', params.get('view'))}/>}
    </footer>
  </div>;
}
