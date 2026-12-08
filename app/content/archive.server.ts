import type {ArchiveWork} from './desert';

const ghostTownPoster = 'https://www.strikeout.us/assets/ghost-town-poster.jpg';

export const archiveWorks: readonly ArchiveWork[] = [
  {
    id: 'ghost-town', kind: 'video', location: 'strikeout', detail: 'film', title: 'ghost town',
    description: 'a short film by matteo salvadei.', cover: ghostTownPoster,
    video: {src: 'https://media.strikeout.us/films/ghost-town-1080p-20261015.mp4', poster: ghostTownPoster},
    href: 'https://www.strikeout.us/#video', linkLabel: 'watch through strikeout',
  },
  {
    id: 'conamore', kind: 'website', location: 'conamore', detail: 'website', title: 'conamore',
    description: 'the project, the myth, and all it contains.',
    href: 'https://www.visitconamore.com/', linkLabel: 'visit conamore',
  },
];
