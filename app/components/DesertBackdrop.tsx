import {useLayoutEffect, useRef, type ReactNode} from 'react';
import {useLocation} from 'react-router';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import landscape from '~/assets/formal-desert-camo-landscape.webp?url';
import portrait from '~/assets/formal-desert-camo-portrait.webp?url';

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

export function DesertBackdropPreload() {
  return <>
    <link rel="preload" as="image" media="(orientation: portrait)" href={portrait} fetchPriority="high"/>
    <link rel="preload" as="image" media="(orientation: landscape)" href={landscape} fetchPriority="high"/>
  </>;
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
      <source media="(orientation: portrait)" srcSet={portrait}/>
      <img src={landscape} alt="" fetchPriority="high"/>
    </picture>
    {children}
  </div>;
}
