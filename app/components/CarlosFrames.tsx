import {useEffect, useRef, type RefObject} from 'react';

// Each sheet contains four seconds from the entrance film, in row-major order.
const sheets = Object.entries(import.meta.glob<string>('../assets/carlos-frames/carlos-*.webp', {
  eager: true, import: 'default', query: '?url',
})).sort(([a], [b]) => a.localeCompare(b)).map(([, url]) => url);
const fps = 6;
const width = 448;
const height = 252;
const duration = 113.5134;

type Props = {
  clock: React.MutableRefObject<number>;
  paused: boolean;
  track: RefObject<HTMLTrackElement>;
  onCaption: (caption: string) => void;
  onEnded?: () => void;
  onError: () => void;
};

export function CarlosFrames({clock, paused, track, onCaption, onEnded, onError}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const images = useRef(new Map<number, HTMLImageElement>());
  const finished = useRef(false);

  useEffect(() => {
    const target = canvas.current;
    const context = target?.getContext('2d');
    if (!target || !context || paused || finished.current) return;
    let timer: number;
    let last = performance.now();
    let waiting: HTMLImageElement | undefined;
    let waitingAt = clock.current;

    function imageFor(sheet: number) {
      let image = images.current.get(sheet);
      if (!image) {
        image = new Image();
        image.decoding = 'async';
        image.src = sheets[sheet];
        images.current.set(sheet, image);
      }
      return image;
    }
    function imageReady() {
      waiting?.removeEventListener('load', imageReady);
      waiting?.removeEventListener('error', imageReady);
      waiting = undefined;
      // Resume at the frame we requested, excluding time spent downloading it.
      clock.current = waitingAt;
      last = performance.now();
      tick();
    }
    function tick() {
      if (!target || !context || document.hidden) return;
      const now = performance.now();
      const elapsed = Math.min(duration, clock.current + (now - last) / 1000);
      last = now;
      const frame = Math.min(Math.floor(duration * fps), Math.floor(elapsed * fps));
      const sheet = Math.floor(frame / 24);
      const cell = frame % 24;
      const image = imageFor(sheet);
      if (!image.complete) {
        waiting = image;
        waitingAt = elapsed;
        image.addEventListener('load', imageReady, {once: true});
        image.addEventListener('error', imageReady, {once: true});
        return;
      }
      if (!image.naturalWidth) {
        images.current.delete(sheet);
        onError();
        return;
      }
      context.drawImage(image, (cell % 4) * width, Math.floor(cell / 4) * height, width, height, 0, 0, width, height);
      target.dataset.frame = String(frame);
      clock.current = elapsed;
      if (cell >= 6 && sheet + 1 < sheets.length) imageFor(sheet + 1);
      images.current.delete(sheet - 1);

      const cues = Array.from(track.current?.track.cues ?? []);
      onCaption(cues.filter(cue => cue.startTime <= elapsed && elapsed < cue.endTime)
        .map(cue => (cue as VTTCue).text).join(' '));
      if (elapsed === duration) {
        finished.current = true;
        onEnded?.();
        return;
      }
      const next = Math.min(duration, (frame + 1) / fps);
      timer = window.setTimeout(tick, Math.max(1, Math.ceil((next - elapsed) * 1000)));
    }

    tick();
    return () => {
      window.clearTimeout(timer);
      waiting?.removeEventListener('load', imageReady);
      waiting?.removeEventListener('error', imageReady);
    };
  }, [paused, clock, track, onCaption, onEnded, onError]);

  return <canvas className="formal-film-frames" width={width} height={height} ref={canvas} aria-hidden="true"/>;
}
