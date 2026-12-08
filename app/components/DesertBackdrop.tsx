import {useLayoutEffect} from 'react';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import landscape from '~/assets/formal-desert-camo-landscape.webp?url';
import portrait from '~/assets/formal-desert-camo-portrait.webp?url';

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

// Keep the visible page between two bands of artwork, as on STRIKEOUT mobile.
export function NetworkViewportAnchor({navigationKey}: {navigationKey: string}) {
  useLayoutEffect(() => {
    if (window.self !== window.top) return;
    const shell = document.querySelector<HTMLElement>('.site-shell.has-desert-backdrop');
    if (!shell) return;

    const root = document.documentElement;
    const mobile = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
    let frame = 0;
    function centerPage() {
      root.toggleAttribute('data-strikeout-bleed', mobile.matches);
      if (!mobile.matches || (window.visualViewport?.scale ?? 1) > 1) return;
      const top = shell!.offsetTop;
      if (Math.abs(window.scrollY - top) > 1) window.scrollTo({top, left: 0, behavior: 'instant'});
    }
    function settle() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(centerPage);
    }
    centerPage();
    settle();
    mobile.addEventListener('change', settle);
    window.addEventListener('pageshow', settle);
    window.addEventListener('resize', settle);
    window.visualViewport?.addEventListener('resize', settle);
    return () => {
      cancelAnimationFrame(frame);
      mobile.removeEventListener('change', settle);
      window.removeEventListener('pageshow', settle);
      window.removeEventListener('resize', settle);
      window.visualViewport?.removeEventListener('resize', settle);
      root.removeAttribute('data-strikeout-bleed');
    };
  }, [navigationKey]);
  return null;
}

export function DesertBackdropPreload() {
  return <>
    <link rel="preload" as="image" media="(orientation: portrait)" href={portrait} fetchPriority="high"/>
    <link rel="preload" as="image" media="(orientation: landscape)" href={landscape} fetchPriority="high"/>
  </>;
}
