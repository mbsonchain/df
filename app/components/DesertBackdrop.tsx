import {useEffect, useRef, useState} from 'react';
import {isCatalogEmbedPath} from '~/lib/catalog-embed';

const files = 'https://cdn.shopify.com/s/files/1/0690/9103/3319/files';
const landscape = files + '/desert-camo-landscape.png?v=1792027789';
const portrait = files + '/desert-camo-portrait.png?v=1792027813';

function candidates(source: string, widths: number[]) {
  return widths.map(width => `${source}&format=webp&width=${width} ${width}w`).join(', ');
}

// Account for the width of the full artwork when object-fit: cover crops the sides.
const landscapeSizes = '(min-aspect-ratio: 5692/3202) 100vw, 178vh';
const portraitSizes = '(min-aspect-ratio: 2539/3300) 100vw, 77vh';
const landscapeSet = candidates(landscape, [960, 1600, 2400]);
const portraitSet = candidates(portrait, [640, 1000, 1600]);

export function hasDesertBackdrop(pathname: string) {
  return pathname === '/network' || pathname.startsWith('/network/') || isCatalogEmbedPath(pathname);
}

export function DesertBackdropPreload() {
  return <>
    <link rel="preload" as="image" media="(orientation: portrait)" imageSrcSet={portraitSet} imageSizes={portraitSizes} fetchPriority="high"/>
    <link rel="preload" as="image" media="(orientation: landscape)" imageSrcSet={landscapeSet} imageSizes={landscapeSizes} fetchPriority="high"/>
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
    <source media="(orientation: portrait)" srcSet={useFallback ? portrait + '&width=1000' : portraitSet} sizes={portraitSizes}/>
    <img ref={image} alt="" src={landscape + '&width=1600'} srcSet={useFallback ? undefined : landscapeSet} sizes={landscapeSizes}
      onError={() => {if (navigator.onLine) setUseFallback(true);}}
      width={5692} height={3202} fetchPriority="high" loading="eager"/>
  </picture>;
}
