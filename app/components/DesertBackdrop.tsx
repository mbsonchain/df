import {useEffect, useRef, useState} from 'react';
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

export function DesertBackdrop() {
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

  return <picture className="desert-backdrop" aria-hidden="true">
    {!useFallback && <source media="(orientation: portrait)" srcSet={portrait}/>}
    <img ref={image} alt="" src={useFallback ? compact : landscape}
      onError={() => {if (navigator.onLine) setUseFallback(true);}}
      width={1536} height={1024} fetchPriority="high" loading="eager"/>
  </picture>;
}
