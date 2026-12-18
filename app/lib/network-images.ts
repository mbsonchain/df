import type {NetworkItem, Reading} from '~/content/network-files';

export function pageImage(file: Reading, page: number) {
  return '/network-files/pages/' + file.pageFolder + '/' + page + '.svg';
}

// Warm the same URL the viewer will display. Let the browser reclaim the
// decoded frame rather than keeping a gallery of large bitmaps alive in JS.
export function prepareImage(src: string, priority: 'high' | 'low' = 'low') {
  const image = new Image();
  image.fetchPriority = priority;
  image.src = src;
  return image.decode().catch(() => {
    // A speculative request may have been discarded. The visible img retries.
  });
}

export function canPrefetch() {
  const connection = (navigator as Navigator & {connection?: {saveData?: boolean}}).connection;
  return !connection?.saveData;
}

export function prepareFile(file: NetworkItem) {
  if (!canPrefetch()) return;
  if (file.kind === 'pdf') void prepareImage(pageImage(file, 1));
  if (file.kind === 'folder') {
    const first = file.files[0];
    if (first?.kind === 'picture') void prepareImage(first.src);
  }
}
