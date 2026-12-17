import carlos from '~/assets/carlos-opening.webp?url';
import heart from '~/assets/formal-network-heart-flower.svg?url';
import {archiveWorks} from './desert';

type FileInfo = {id: string; title: string; name: string};
export type NetworkFile = FileInfo & (
  | {kind: 'film' | 'app'; src: string; href: string; action: string}
  | {kind: 'picture' | 'sketch'; src: string; alt: string}
  | {kind: 'paper'; text: string; href: string; action: string}
);
export type Folder = {kind: 'folder'; id: string; name: string; files: NetworkFile[]};

const film = archiveWorks.find(work => work.id === 'ghost-town')!;
const atlas = archiveWorks.find(work => work.id === 'conamore')!;
const art = atlas.href + 'assets/';

// Both views use this list. Each loose file or folder appears once on the desktop.
// Use only published excerpts here. The notes link back to the full travel guide.
export const desktopItems: (NetworkFile | Folder)[] = [
  {
    id: film.id, kind: 'film', name: 'ghost town.mp4', title: film.title,
    src: film.cover!, href: film.href, action: 'watch on STRIKEOUT',
  },
  {
    id: 'notes', kind: 'folder', name: 'field notes',
    files: [
      {
        id: 'sunset-cliffs', kind: 'paper', name: 'sunset cliffs.txt', title: 'Sunset Cliffs',
        text: "Interestingly enough, the sun here actually goes down behind you. Everybody faces the water anyway, and locals will still argue that the sunset here is better than anywhere else in CONAMORE. It's about the colors, they say. You can see the sun anytime.",
        href: atlas.href + 'travel/sunset-cliffs', action: 'read in the travel guide',
      },
      {
        id: 'freetown', kind: 'paper', name: 'freetown.txt', title: 'Freetown',
        text: 'Wherever you go, Freetown is full of life and movement. But in the late afternoon at the beach, for a few minutes, everybody seems to stop in the middle of whatever it is they’re doing. Time stops and the only thing that moves are the crashing waves.',
        href: atlas.href + 'travel/freetown', action: 'read in the travel guide',
      },
      {
        id: 'greenpoint', kind: 'paper', name: 'greenpoint.txt', title: 'Greenpoint',
        text: 'At first you’ll see an untouched green coast, quickly followed by little painted houses that climb the rolling hills surrounding the crescent-shaped harbor. Almost everyone has an ocean view here. Most people get around by bicycle or golf cart, although you can get just about anywhere worth going on foot.',
        href: atlas.href + 'travel/greenpoint', action: 'read in the travel guide',
      },
    ],
  },
  {
    id: 'carlos-still', kind: 'picture', name: 'carlos.webp', title: 'carlos',
    src: carlos, alt: 'Carlos standing in the doorway of Arion Press in the opening frame of the Network film.',
  },
  {
    id: 'interview', kind: 'paper', name: 'interview.txt', title: 'October 14, 2026',
    text: 'DF: You’ve talked a lot about what you want to give people. Before any of this is out in the world, what has CONAMORE already given you?\n\nMS: Everything.',
    href: atlas.href + 'visit', action: 'read the interview',
  },
  {
    id: atlas.id, kind: 'app', name: 'visit CONAMORE', title: 'visit CONAMORE',
    src: art + 'conamore-transit-terrain.webp', href: atlas.href, action: 'open the map',
  },
  {
    id: 'vegetato', kind: 'picture', name: 'vegetato.webp', title: 'desert vegetato',
    src: '/formal-street-vegetato-desert.webp', alt: 'Desert FORMAL’s gold and brown camouflage print.',
  },
  {
    id: 'trailer', kind: 'film', name: 'CONAMORE trailer.mp4', title: 'CONAMORE trailer',
    src: art + 'conamore-collection-logo.png', href: 'https://www.instagram.com/p/DUwRLOKjEP8/',
    action: 'watch on instagram',
  },
  {
    id: 'sketches', kind: 'folder', name: 'sketches',
    files: [1, 2, 3, 4, 5].map(n => ({
      id: 'flower-' + n, kind: 'sketch', name: 'flower 0' + n + '.svg', title: 'flower 0' + n,
      src: art + 'conamore-flower-sketch-' + n + '.svg', alt: 'Pink CONAMORE flower study ' + n,
    })),
  },
  {
    id: 'heart', kind: 'sketch', name: 'heart.svg', title: 'desert FORMAL',
    src: heart, alt: 'The heart-shaped flower of the desert FORMAL network.',
  },
];

// Interleave sketches and notes with the films and studio material. New files
// without an editorial position still appear in the reader, in desktop order.
const sequence = [
  'ghost-town', 'sunset-cliffs', 'carlos-still', 'flower-1', 'interview',
  'trailer', 'flower-2', 'vegetato', 'greenpoint', 'flower-3',
  'conamore', 'flower-4', 'freetown', 'flower-5', 'heart',
];
const position = new Map(sequence.map((id, i) => [id, i]));
export const networkFiles = desktopItems
  .flatMap(item => item.kind === 'folder' ? item.files : [item])
  .sort((a, b) => (position.get(a.id) ?? sequence.length) - (position.get(b.id) ?? sequence.length));
