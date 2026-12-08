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
