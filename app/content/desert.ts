import type {HostedVideo} from './media';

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
  video?: HostedVideo;
};

const ghostTownPoster = 'https://www.strikeout.us/assets/ghost-town-poster.jpg';

export const archiveWorks: readonly ArchiveWork[] = [
  {
    id: 'ghost-town', kind: 'video', location: 'strikeout', detail: 'film', title: 'ghost town',
    description: 'A short film by Matteo Alessandro Salvadei. Shot on location in Palos Verdes and Malibu, California.', cover: ghostTownPoster,
    video: {src: 'https://media.strikeout.us/films/ghost-town-1080p-20261015.mp4', poster: ghostTownPoster},
    href: 'https://www.strikeout.us/ghosts', linkLabel: 'watch on STRIKEOUT ↗',
  },
  {
    id: 'conamore', kind: 'website', location: 'conamore', detail: 'website', title: 'visit CONAMORE',
    description: 'In Sunset Cliffs, everybody faces the water to watch the sunset. The sun goes down behind them. Explore CONAMORE by road, rail and ferry.',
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
