import roma from './roma-9-23.json';
import {archiveWorks} from './desert';

type Entry = {id: string; name: string; title: string};
export type Project = Entry & {kind: 'film' | 'app'; src: string; href: string};
export type Artwork = Entry & {kind: 'picture' | 'sketch'; src: string; alt: string; thumb?: string};
export type Reading = Entry & {kind: 'pdf'; src: string; pageFolder: string; pages: number; width: number; height: number};
export type Folder = {kind: 'folder'; id: string; name: string; files: Artwork[]};
export type NetworkItem = Project | Reading | Artwork | Folder;
export type OpenFile = (file: NetworkItem) => void;

const film = archiveWorks.find(work => work.id === 'ghost-town')!;
const atlas = archiveWorks.find(work => work.id === 'conamore')!;
const art = atlas.href + 'assets/';
const files = '/network-files/';
const rome = files + 'roma-9-23/';

export const desktopItems: NetworkItem[] = [
  {
    id: film.id, kind: 'film', name: 'ghost town.mp4', title: film.title,
    src: film.cover!, href: '/network/archive/' + film.id,
  },
  {id: 'notes', kind: 'folder', name: 'field notes', files: []},
  {
    id: 'anarchia', kind: 'picture', name: 'anarchia', title: 'anarchia',
    src: files + 'anarchy.webp', alt: 'Italian graffiti and a circled A on a low wall beneath an iron fence.',
  },
  {
    id: 'rebirth', kind: 'pdf', name: 'Rebirth.pdf', title: 'Rebirth',
    src: files + 'rebirth.webp', pageFolder: 'rebirth', pages: 21, width: 1344, height: 1764,
  },
  {
    id: atlas.id, kind: 'app', name: 'visit CONAMORE', title: 'visit CONAMORE',
    src: art + 'conamore-transit-terrain.webp', href: '/network/archive/' + atlas.id,
  },
  {
    id: 'passmore', kind: 'pdf', name: 'passmore - fascism', title: 'passmore - fascism',
    // Include the PDF revision in the scan path so cached pages never cross editions.
    src: files + 'passmore.webp', pageFolder: 'passmore-980d59f9', pages: 59, width: 1720, height: 2710,
  },
  {
    id: 'roma-9-23', kind: 'folder', name: 'roma 9.23',
    files: roma.map(({file, alt}) => {
      const frame = file.split('.')[0];
      return {
        id: 'roma-' + frame, kind: 'picture', name: frame, title: 'roma 9.23 / ' + frame,
        src: rome + file, thumb: rome + 'thumbs/' + file, alt,
      };
    }),
  },
  {
    id: 'sketches', kind: 'folder', name: 'sketches',
    files: [1, 2, 3, 4, 5].map(n => ({
      id: 'flower-' + n, kind: 'sketch', name: 'flower 0' + n + '.svg', title: 'flower 0' + n,
      src: art + 'conamore-flower-sketch-' + n + '.svg', alt: 'Pink CONAMORE flower study ' + n,
    })),
  },
  {
    id: 'speranza', kind: 'picture', name: 'speranza', title: 'speranza',
    src: files + 'speranza.webp', alt: 'A dog barely visible in the dark.',
  },
  {id: 'throwaways', kind: 'folder', name: 'throwaways', files: []},
  {
    id: 'camporella-boardwalk', kind: 'picture', name: 'camporella boardwalk', title: 'camporella boardwalk',
    src: files + 'camporella-boardwalk.webp', alt: 'A line of lamps and winding trails of light along the boardwalk at night.',
  },
  {
    id: 'facce', kind: 'picture', name: 'facce', title: 'facce',
    src: files + 'facce.webp', alt: 'Smiling faces painted on a concrete barrier beneath tall grass at sunset.',
  },
  {
    id: 'waimea', kind: 'picture', name: 'waimea', title: 'waimea',
    src: files + 'waimea.webp', alt: 'A red dirt path through trees overlooking Waimea under a lavender sky.',
  },
];

// Folders occupy one stop each. Their contents stay in their own window.
const sequence = [
  'ghost-town', 'anarchia', 'roma-9-23', 'rebirth', 'speranza', 'sketches',
  'conamore', 'camporella-boardwalk', 'passmore', 'facce', 'notes', 'waimea', 'throwaways',
];
const position = new Map(sequence.map((id, i) => [id, i]));
export const networkFiles = [...desktopItems]
  .sort((a, b) => (position.get(a.id) ?? sequence.length) - (position.get(b.id) ?? sequence.length));

export function topLevelId(id: string) {
  if (id === 'anarchy') return 'anarchia';
  return networkFiles.find(item => item.kind === 'folder' && item.files.some(file => file.id === id))?.id ?? id;
}
