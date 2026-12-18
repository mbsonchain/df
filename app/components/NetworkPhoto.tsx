import {useEffect, useState} from 'react';
import type {Artwork} from '~/content/network-files';
import {networkImage, previewUrl} from '~/lib/network-images';

// Mount with key={file.id}. Every exposure owns its requests, so a late load
// can never replace a different photograph or hold up its caption and number.
export function NetworkPhoto({file, active = true}: {file: Artwork; active?: boolean}) {
  const preview = previewUrl(file.src);
  const original = networkImage(file.src).src;
  const [phase, setPhase] = useState<'preview' | 'full' | 'fallback' | 'failed'>(preview === original ? 'full' : 'preview');
  const [ready, setReady] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const showPreview = preview !== original && !ready;
  const src = phase === 'fallback' ? file.src : original;

  useEffect(() => {
    if (!active || ready || phase === 'failed') return;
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
  }, [active, ready, phase, original, file.src, previewReady]);

  const props = {
    'data-file': file.id, className: file.clockwise ? 'frame-clockwise' : undefined,
    draggable: false, decoding: 'async' as const,
  };
  return <>
    {showPreview && <img key={'preview-' + attempt} {...props} src={preview}
      {...{fetchpriority: active ? 'high' : 'low'}} alt="" aria-hidden="true"
      style={{opacity: previewReady ? 1 : 0}} onLoad={() => setPreviewReady(true)}/>}
    {(phase === 'full' || phase === 'fallback') &&
      <img key={src} {...props} {...{fetchpriority: 'high'}} src={src} alt={file.alt}
        style={{opacity: ready ? 1 : 0}} onLoad={() => setReady(true)}
        onError={() => setPhase(src === original && original !== file.src ? 'fallback' : 'failed')}/>}
    {phase === 'failed' && !previewReady && <button className="photo-retry" type="button" onClick={() => {
      setAttempt(n => n + 1);
      setPhase('preview');
    }}>retry</button>}
  </>;
}
