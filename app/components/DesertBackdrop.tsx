import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {useLocation} from 'react-router';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import desertGold from '~/assets/formal-desert-gold-vegetato.webp?url';

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

export function DesertBackdropPreload() {
  return <link rel="preload" as="image" href={desertGold} fetchPriority="high"/>;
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
    const frame = requestAnimationFrame(alignSheet);
    window.addEventListener('pageshow', alignSheet);
    window.addEventListener('resize', alignSheet);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pageshow', alignSheet);
      window.removeEventListener('resize', alignSheet);
    };
  }, [key]);

  return <div ref={sheet} className="network-sheet">
    <picture className="network-scenery" aria-hidden="true">
      <img src={desertGold} width="1254" height="1254" alt="" fetchPriority="high"/>
    </picture>
    {children}
  </div>;
}
