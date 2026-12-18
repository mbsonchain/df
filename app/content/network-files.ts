import albums from './network-albums.json';
import roma from './roma-9-23.json';
import {archiveWorks} from './desert';

type Entry = {id: string; name: string; title: string};
export type Project = Entry & {kind: 'film' | 'app'; src: string; href: string};
export type Artwork = Entry & {kind: 'picture' | 'sketch'; src: string; alt: string; thumb?: string; portrait?: boolean; clockwise?: boolean};
export type Reading = Entry & {kind: 'pdf'; src: string; pageFolder: string; pages: number; width: number; height: number};
type Clip = Entry & {kind: 'clip'; src: string; alt: string; poster: string; portrait: boolean};
export type MediaFile = Artwork | Clip;
export type Folder = {kind: 'folder'; id: string; name: string; files: MediaFile[]};
export type NetworkItem = Project | Reading | Artwork | Folder;
export type OpenFile = (file: NetworkItem) => void;

const film = archiveWorks.find(work => work.id === 'ghost-town')!;
const atlas = archiveWorks.find(work => work.id === 'conamore')!;
const art = atlas.href + 'assets/';
const files = '/network-files/';
type Frame = Pick<Artwork, 'alt' | 'portrait' | 'clockwise'> & {file: string};

function album(path: keyof typeof albums | 'roma-9-23', name: string): Folder {
  const frames: Frame[] = path === 'roma-9-23' ? roma : albums[path];
  const id = path.replaceAll('/', '-');
  const prefix = path === 'roma-9-23' ? 'roma' : id;
  return {
    id, name, kind: 'folder',
    files: frames.map(({file, ...frame}): Artwork => {
      const key = file.split('.')[0];
      return {
        ...frame, kind: 'picture', id: prefix + '-' + key, name: key,
        title: name + ' / ' + key, src: files + path + '/' + file,
      };
    }),
  };
}

const greenpoint = album('greenpoint-13-06-26', 'greenpoint 13.06.26');
function clip(name: string, alt: string, portrait = false): Clip {
  const path = files + greenpoint.id + '/' + name;
  return {
    kind: 'clip', id: greenpoint.id + '-' + name, name, alt, portrait,
    title: greenpoint.name + ' / ' + name, src: path + '.mp4', poster: path + '.webp',
  };
}
greenpoint.files.push(
  clip('freetown', 'The camera pans from the sea across a sandy beach to palms and green mountains.'),
  clip('countryside', 'A roadside lookout above a green valley, then a winding road over the red hood of a car.', true),
);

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
  album('roma-9-23', 'roma 23.09.26'),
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
  {
    id: 'new-hollywood', kind: 'picture', name: 'new hollywood', title: 'new hollywood',
    src: files + 'new-hollywood/portrait.webp', alt: 'Two men under the trees on a rooftop at dusk.',
  },
  album('birth', 'birth'),
  album('rebirth-photos', 'rebirth'),
  album('hollywood', 'hollywood'),
  album('freetown-01-03-25', 'freetown 01.03.25'),
  album('birds', 'birds'),
  {
    id: 'freetown-sunset', kind: 'picture', name: 'freetown sunset', title: 'freetown sunset',
    src: files + 'freetown-sunset.webp', alt: 'A golden sun above the ocean, with a lifeguard tower silhouetted on the beach.',
  },
  album('camporella-centrale', 'camporella centrale'),
  album('open-city-19-10-25', 'open city 19.10.25'),
  greenpoint,
  album('the-leap-of-faith', 'the leap of faith'),
  {
    id: 'hollywood-is-dead', kind: 'pdf', name: 'hollywood is dead.pdf', title: 'hollywood is dead',
    src: files + 'pages/hollywood-is-dead/1.svg', pageFolder: 'hollywood-is-dead', pages: 21, width: 1344, height: 1764,
  },
];

// Folders occupy one stop each. Their contents stay in their own window.
const sequence = [
  'ghost-town', 'anarchia', 'roma-9-23', 'birth', 'new-hollywood', 'hollywood-is-dead', 'rebirth',
  'birds', 'speranza', 'sketches', 'rebirth-photos', 'conamore', 'camporella-boardwalk',
  'camporella-centrale', 'passmore', 'open-city-19-10-25', 'facce', 'notes',
  'hollywood', 'freetown-sunset', 'freetown-01-03-25', 'the-leap-of-faith', 'waimea', 'greenpoint-13-06-26', 'throwaways',
];
const position = new Map(sequence.map((id, i) => [id, i]));
export const networkFiles = [...desktopItems]
  .sort((a, b) => (position.get(a.id) ?? sequence.length) - (position.get(b.id) ?? sequence.length));

export function topLevelId(id: string) {
  if (id === 'anarchy') return 'anarchia';
  if (id === 'new-hollywood-portrait') return 'new-hollywood';
  if (id === 'new-hollywood-2024-fast-company') return 'hollywood-is-dead';
  if (id === 'hollywood-1') return 'freetown-01-03-25';
  if (id === 'hollywood-2') return 'birth';
  if (id === 'freetown-01-03-25-CIMG1343' || id === 'freetown-01-03-25-CIMG1346') return 'the-leap-of-faith';
  return networkFiles.find(item => item.kind === 'folder' && item.files.some(file => file.id === id))?.id ?? id;
}
