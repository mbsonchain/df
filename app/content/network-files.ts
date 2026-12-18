import roma from './roma-9-23.json';
import {archiveWorks} from './desert';

type FileInfo = {id: string; title: string; name: string};
export type NetworkFile = FileInfo & (
  | {kind: 'film' | 'app' | 'pdf'; src: string; href: string; action: string}
  | {kind: 'picture' | 'sketch'; src: string; alt: string; thumb?: string}
  | {kind: 'paper'; text: string; href: string; action: string}
);
export type Folder = {kind: 'folder'; id: string; name: string; files: NetworkFile[]};

const film = archiveWorks.find(work => work.id === 'ghost-town')!;
const atlas = archiveWorks.find(work => work.id === 'conamore')!;
const art = atlas.href + 'assets/';
const files = '/network-files/';
const rome = files + 'roma-9-23/';

// Both views use this list. Each loose file or folder appears once on the desktop.
export const desktopItems: (NetworkFile | Folder)[] = [
  {
    id: film.id, kind: 'film', name: 'ghost town.mp4', title: film.title,
    src: film.cover!, href: '/network/archive/' + film.id, action: 'about the film',
  },
  {
    id: 'notes', kind: 'folder', name: 'field notes',
    files: [],
  },
  {
    id: 'anarchy', kind: 'picture', name: 'anarchy', title: 'anarchy',
    src: files + 'anarchy.webp', alt: 'Italian graffiti and a circled A on a low wall beneath an iron fence.',
  },
  {
    id: 'rebirth', kind: 'pdf', name: 'Rebirth.pdf', title: 'Rebirth',
    src: files + 'rebirth.webp', href: files + 'rebirth.pdf', action: 'read PDF',
  },
  {
    id: atlas.id, kind: 'app', name: 'visit CONAMORE', title: 'visit CONAMORE',
    src: art + 'conamore-transit-terrain.webp', href: '/network/archive/' + atlas.id, action: 'about the map',
  },
  {
    id: 'passmore', kind: 'pdf', name: 'Passmore.pdf', title: 'Fascism — Kevin Passmore',
    src: files + 'passmore.webp', href: files + 'passmore.pdf', action: 'read PDF',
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
];

// Keep the sketches interspersed, then run the roll in camera order.
const sequence = [
  'ghost-town', 'anarchy', 'flower-1', 'rebirth',
  'flower-2', 'passmore', 'flower-3', 'conamore',
  'flower-4', 'flower-5',
];
const position = new Map(sequence.map((id, i) => [id, i]));
export const networkFiles = desktopItems
  .flatMap(item => item.kind === 'folder' ? item.files : [item])
  .sort((a, b) => (position.get(a.id) ?? sequence.length) - (position.get(b.id) ?? sequence.length));
