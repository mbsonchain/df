import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {useLocation} from 'react-router';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';

// Used by the document's inline style and preload, both relative to the storefront.
export const desertGoldPrint = '/formal-street-vegetato-repeat.svg';

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

export function DesertBackdropPreload() {
  return <link rel="preload" as="image" href={desertGoldPrint} fetchPriority="high"/>;
}

export function NetworkSheet({children}: {children: ReactNode}) {
  const sheet = useRef<HTMLDivElement>(null);
  const {key} = useLocation();

  useLayoutEffect(() => {
    function alignSheet() {
      if (!sheet.current || (window.visualViewport?.scale ?? 1) > 1) return;
      const top = sheet.current.offsetTop;
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({top, left: 0, behavior: 'instant'});
    }

    alignSheet();
    let frame = requestAnimationFrame(alignSheet);
    function scheduleAlign() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(alignSheet);
    }
    window.addEventListener('pageshow', scheduleAlign);
    window.addEventListener('resize', scheduleAlign);
    window.visualViewport?.addEventListener('resize', scheduleAlign);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pageshow', scheduleAlign);
      window.removeEventListener('resize', scheduleAlign);
      window.visualViewport?.removeEventListener('resize', scheduleAlign);
    };
  }, [key]);

  return <div ref={sheet} className="network-sheet">
    <div className="network-scenery" aria-hidden="true"/>
    {children}
  </div>;
}
