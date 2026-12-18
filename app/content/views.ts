export const galleryViews = ['view one', 'view all'] as const;
export const networkViews = ['desert', 'FORMAL'] as const;
export const galleryViewKeys = ['single', 'all'] as const;
export const networkViewKeys = ['desert', 'formal'] as const;
export const galleryViewLinks = ['/gallery', '/gallery/all'] as const;
export const archiveViewLinks = ['/network/archive', '/network/archive/all'] as const;
export const networkViewLinks = ['/network?view=desert', '/network?view=formal'] as const;

type ViewLinks = readonly [string, string];

export function viewAtPath(pathname: string, links: ViewLinks) {
  const path = pathname.replace(/\/+$/, '');
  return path === links[0] ? 0 : path === links[1] ? 1 : null;
}

// Old bookmarks may also identify a specific item or work. Only remove the view.
export function legacyViewPath(requestUrl: string, links: ViewLinks) {
  const url = new URL(requestUrl);
  const view = url.searchParams.get('view');
  if (view === null) return null;
  url.searchParams.delete('view');
  const all = viewAtPath(url.pathname, links) === 1 || viewIndex('gallery', view) === 1;
  return links[all ? 1 : 0] + url.search;
}

// Keep shared links from earlier previews working as the view names evolve.
export function viewIndex(section: 'gallery' | 'network', value: string | null) {
  const aliases: Record<string, string> = section === 'gallery'
    ? {one: 'single', conveyor: 'single', scattered: 'all', multi: 'all', capsule: 'all'}
    : {journal: 'formal', live: 'desert', projects: 'formal', portfolio: 'formal', stuff: 'formal', explore: 'desert', all: 'desert', everything: 'desert'};
  const keys: readonly string[] = section === 'gallery' ? galleryViewKeys : networkViewKeys;
  const defaultIndex = section === 'network' ? 1 : 0;
  const index = keys.indexOf(aliases[value ?? ''] ?? value ?? keys[defaultIndex]);
  return index < 0 ? defaultIndex : index;
}
