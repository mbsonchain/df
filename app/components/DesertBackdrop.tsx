import {useEffect, useRef, useState} from 'react';
import {useLocation} from 'react-router';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';
import landscape from '~/assets/formal-desert-camo-landscape.webp?url';
import portrait from '~/assets/formal-desert-camo-portrait.webp?url';
import compact from '~/assets/formal-desert-camo-compact.webp?url';

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

export function DesertBackdropPreload() {
  return <>
    <link rel="preload" as="image" media="(orientation: portrait)" href={portrait} fetchPriority="high"/>
    <link rel="preload" as="image" media="(orientation: landscape)" href={landscape} fetchPriority="high"/>
  </>;
}

export function DesertBackdrop({networkPanel}: {networkPanel: boolean}) {
  const {key} = useLocation();
  const image = useRef<HTMLImageElement>(null);
  const [useFallback, setUseFallback] = useState(false);

  useEffect(() => {
    const img = image.current;
    if (!img) return;
    const failed = () => img.complete && !img.naturalWidth && Boolean(img.currentSrc);
    // A preload can fail before React starts listening for image errors.
    if (failed() && navigator.onLine) setUseFallback(true);
    function reconnect() {
      if (failed()) setUseFallback(previous => !previous);
    }
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, []);

  useEffect(() => {
    if (!networkPanel) return;
    const panel = document.querySelector<HTMLElement>('.site-shell.has-desert-backdrop');
    if (!panel) return;
    const touch = window.matchMedia('(pointer: coarse)');
    const viewport = window.visualViewport;
    let frame = 0;
    function align() {
      if (!panel || !touch.matches || (viewport && viewport.scale > 1) || panel.querySelector('dialog[open]')) return;
      // Leave real photographic document content beyond both ends of the visible panel.
      const offset = panel.getBoundingClientRect().top;
      if (Math.abs(offset) > 1) window.scrollTo({top: window.scrollY + offset, behavior: 'instant'});
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(align);
    }
    schedule();
    window.addEventListener('pageshow', schedule);
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    touch.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pageshow', schedule);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      touch.removeEventListener('change', schedule);
    };
  }, [networkPanel, key]);

  return <picture className="desert-backdrop" aria-hidden="true">
    {!useFallback && <source media="(orientation: portrait)" srcSet={portrait}/>}
    <img ref={image} alt="" src={useFallback ? compact : landscape}
      onError={() => {if (navigator.onLine) setUseFallback(true);}}
      width={1536} height={1024} fetchPriority="high" loading="eager"/>
  </picture>;
}
