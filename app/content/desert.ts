export type Offering = {
  id: string;
  kind: 'text' | 'video' | 'website' | 'collage';
  location: string;
  detail: string;
  title: string;
  description: string;
  href?: string;
  cover?: string;
};

export const retiredOfferingIds = new Set(['note', 'conamore-launch', 'amore-point']);

type ArchiveWork = Offering & {
  href: string;
  linkLabel: string;
};

const ghostTownPoster = '/network-files/ghost-town-driving.webp';

export const archiveWorks: readonly ArchiveWork[] = [
  {
    id: 'ghost-town', kind: 'video', location: 'strikeout', detail: 'film', title: 'GHOST TOWN',
    description: 'A short film and reminder to live in the present. Directed, edited, and mixed by Matteo Alessandro Salvadei. Runtime 13:41. Watch now on Strikeout.',
    cover: ghostTownPoster,
    href: 'https://www.strikeout.us/ghosts', linkLabel: 'Watch GHOST TOWN on Strikeout',
  },
  {
    id: 'conamore', kind: 'website', location: 'conamore', detail: 'website', title: 'visit CONAMORE',
    description: 'Explore the Free Territory of CONAMORE by road, rail and ferry. Brought to you by the CONAMORE Board of Tourism and sponsored by the US Company.',
    href: 'https://www.visitconamore.com/', linkLabel: 'open the map ↗',
  },
];

export function archiveReturnHref(id: string) {
  const slug = encodeURIComponent(id);
  return `/network/archive?work=${slug}#offering-${slug}`;
}

export const desertOfferings: readonly Offering[] = [
  ...archiveWorks,
  {id: 'carlos', kind: 'video', location: 'desert', detail: 'an introduction', title: 'carlos / introducing desert FORMAL', description: 'watch the introduction, then enter the archive.', href: '/network?view=desert'},
];
