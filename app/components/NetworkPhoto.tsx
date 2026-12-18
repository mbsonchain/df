import {useCallback, useEffect, useLayoutEffect, useState} from 'react';
import type {Artwork} from '~/content/network-files';
import {networkImage, previewUrl} from '~/lib/network-images';

// A load event can arrive before an asynchronously decoded frame can paint.
async function whenDecoded(image: HTMLImageElement, show: () => void) {
  try { await image.decode(); } catch { /* Older WebKit can reject a loaded image. */ }
  if (image.isConnected && image.complete && image.naturalWidth) show();
}

export function NetworkPhoto({file, active = true, onDisplay, retained = false}: {
  file: Artwork; active?: boolean; onDisplay?: (picture: Artwork | null) => void; retained?: boolean;
}) {
  const preview = previewUrl(file.src);
  const original = networkImage(file.src).src;
  const [phase, setPhase] = useState<'preview' | 'full' | 'fallback' | 'failed'>(preview === original ? 'full' : 'preview');
  const [ready, setReady] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const showPreview = preview !== original && !ready;
  const src = phase === 'fallback' ? file.src : original;
  const retry = useCallback(() => {
    if (!previewReady) setAttempt(n => n + 1);
    setPhase(previewReady || preview === original ? 'full' : 'preview');
  }, [previewReady, preview, original]);

  useLayoutEffect(() => {
    if (ready || previewReady) onDisplay?.(file);
    else if (phase === 'failed') onDisplay?.(null);
  }, [ready, previewReady, file, phase, onDisplay]);

  useEffect(() => {
    if (!active || ready) return;
    if (phase === 'failed') {
      window.addEventListener('online', retry);
      return () => window.removeEventListener('online', retry);
    }
    if (phase === 'preview') {
      // Only ask for large files when the swipe rests on this exposure.
      const id = window.setTimeout(() => setPhase('full'), 100);
      return () => window.clearTimeout(id);
    }
    const timer = window.setTimeout(() => {
      if (phase === 'full' && original !== file.src) setPhase('fallback');
      else setPhase('failed');
    }, phase === 'full' && !previewReady ? 4000 : 15000);
    return () => window.clearTimeout(timer);
  }, [active, ready, phase, original, file.src, previewReady, retry]);

  const props = {
    'data-file': file.id, className: file.clockwise ? 'frame-clockwise' : undefined,
    draggable: false, decoding: 'async' as const,
  };
  return <>
    {showPreview && <img key={'preview-' + attempt} {...props} src={preview}
      {...{fetchpriority: active ? 'high' : 'low'}} alt="" aria-hidden="true"
      style={{opacity: previewReady ? 1 : 0}} onLoad={event => whenDecoded(event.currentTarget, () => setPreviewReady(true))}/>}
    {(phase === 'full' || phase === 'fallback') && (!retained || ready) &&
      <img key={src} {...props} {...{fetchpriority: 'high'}} src={src} alt={retained ? '' : file.alt}
        style={{opacity: ready ? 1 : 0}} onLoad={event => whenDecoded(event.currentTarget, () => setReady(true))}
        onError={() => setPhase(src === original && original !== file.src ? 'fallback' : 'failed')}/>}
    {phase === 'failed' && !previewReady &&
      <button className="photo-retry" type="button" onClick={retry}>retry</button>}
  </>;
}
