import type {HostedVideo} from './media';

export type WorkSummary = {
  id: string;
  kind: 'film' | 'website';
  location: string;
  title: string;
  description: string;
  cover?: string;
};

export type NetworkWork = WorkSummary & {
  destination: {label: string; href: string};
  video?: HostedVideo;
};

const ghostTownPoster = 'https://www.strikeout.us/assets/ghost-town-poster.jpg';

// These two works are also publicly distributed by their original publishers.
// Keep the archive list and any future member-only media references on the server.
const works: readonly NetworkWork[] = [
  {
    id: 'ghost-town', kind: 'film', location: 'strikeout', title: 'ghost town',
    description: 'a short film by matteo salvadei.',
    cover: ghostTownPoster,
    video: {src: 'https://media.strikeout.us/films/ghost-town-1080p-20261015.mp4', poster: ghostTownPoster},
    destination: {label: 'watch through strikeout', href: 'https://www.strikeout.us/#video'},
  },
  {
    id: 'conamore', kind: 'website', location: 'conamore', title: 'conamore',
    description: 'the project, the myth, and all it contains.',
    destination: {label: 'visit conamore', href: 'https://www.visitconamore.com/'},
  },
];

export function listWorks(): WorkSummary[] {
  return works.map(({id, kind, location, title, description, cover}) =>
    ({id, kind, location, title, description, cover}));
}

export function findWork(id: string | undefined) {
  return works.find(work => work.id === id);
}
