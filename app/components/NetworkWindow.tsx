import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {Artwork, Folder, MediaFile, NetworkItem, Reading} from '~/content/network-files';
import {FileButton} from './NetworkDesktop';
import {NetworkProject} from './NetworkProject';
import {NetworkPhoto} from './NetworkPhoto';
import {canPrefetch, networkImage, pageImage, warmPreview} from '~/lib/network-images';

type Close = () => void;

function CloseButton({label, close}: {label: string; close: Close}) {
  return <button type="button" className="file-close" aria-label={label} onClick={close}>×</button>;
}

type Step = (delta: number) => void;

function withinPhotoHeight(frame: Element, y: number) {
  const {top, width, height} = frame.getBoundingClientRect();
  // Only the visible exposure counts. A pending image can share the frame
  // with the previous one, and object-fit: contain can leave space above it.
  const media = frame.querySelector('video') ??
    Array.from(frame.querySelectorAll('img')).find(image => image.style.opacity !== '0');
  let visibleHeight = height;
  if (media) {
    const w = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth;
    const h = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight;
    if (w && h) {
      const ratio = media.classList.contains('frame-clockwise') ? h / w : w / h;
      visibleHeight = Math.min(height, width / ratio);
    }
  }
  return Math.abs(y - (top + height / 2)) <= visibleHeight / 2;
}

function FileControls({folder, index, step}: {folder: Folder; index: number; step: Step}) {
  return <div className="photo-controls" translate="no">
    <button type="button" aria-label="Previous file" aria-disabled={index === 0} onClick={() => step(-1)}>←</button>
    {/* Replace the complete readout each step. The two buttons keep their focus. */}
    <span key={index}>{`${index + 1} / ${folder.files.length}`}</span>
    <button type="button" aria-label="Next file" aria-disabled={index === folder.files.length - 1} onClick={() => step(1)}>→</button>
  </div>;
}

function Photo({file, close, folder, index = 0, step}: {
  file: MediaFile; close: Close; folder?: Folder; index?: number; step?: Step;
}) {
  const wheel = useRef({x: 0, y: 0, last: 0, turned: false});
  // Keep the last painted photo and its frame mounted until the new selection
  // can paint. Rapid steps replace only the pending request.
  const [painted, setPainted] = useState<Artwork | null>(null);
  const retained = file.kind === 'picture' && painted?.id !== file.id ? painted : null;
  const inAlbum = !!folder && file.kind !== 'sketch';
  const frame = inAlbum ? ((retained ?? file).portrait ? 'portrait' : 'landscape') : undefined;
  const previous = folder?.files[index - 1];
  const next = folder?.files[index + 1];

  useLayoutEffect(() => {
    if (file.kind !== 'picture') setPainted(null);
  }, [file.kind]);

  useEffect(() => {
    if (!inAlbum || !canPrefetch()) return;
    const cancel: Array<() => void> = [];
    const timeout = window.setTimeout(() => {
      for (const neighbor of [next, previous]) {
        if (neighbor) cancel.push(warmPreview(neighbor.kind === 'clip' ? neighbor.poster : neighbor.src));
      }
    }, 100);
    return () => {
      window.clearTimeout(timeout);
      cancel.forEach(stop => stop());
    };
  }, [inAlbum, next, previous]);

  return <div className="file-photo" onWheel={event => {
    if (!step || event.ctrlKey || !frame) return;
    const now = event.timeStamp;
    const gesture = wheel.current;
    // A diagonal trackpad flick can change its dominant axis or sign many
    // times during momentum. Rearm only after the gesture has gone quiet.
    if (now - gesture.last > 190) {
      gesture.x = gesture.y = 0;
      gesture.turned = false;
    }
    gesture.last = now;
    if (gesture.turned) return;
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 100 : 1;
    gesture.x += event.deltaX * unit;
    gesture.y += event.deltaY * unit;
    const delta = Math.abs(gesture.x) > Math.abs(gesture.y) ? gesture.x : gesture.y;
    if (Math.abs(delta) >= 38) {
      gesture.turned = true;
      step(Math.sign(delta));
    }
  }}>
    <figure className="network-preview">
      <div className={'network-image network-image-' + file.kind} data-frame={frame}>
        {file.kind === 'clip'
          ? <video key={file.id} autoPlay muted loop playsInline disablePictureInPicture disableRemotePlayback
              preload="auto" src={file.src} poster={networkImage(file.poster).src} aria-label={file.alt}/>
          : file.kind === 'picture' ? <>
              <NetworkPhoto key={file.id} file={file} onDisplay={folder ? setPainted : undefined}/>
              {retained && <NetworkPhoto key={retained.id} file={retained} active={false} retained/>}
            </>
          : <img data-file={file.id} {...networkImage(file.src)} alt={file.alt} draggable={false}/>}
        <CloseButton label={frame ? 'Close folder' : folder ? 'Back to ' + folder.name : 'Close photo'} close={close}/>
      </div>
      <figcaption className="preview-title" aria-live="polite">{file.title}</figcaption>
    </figure>
    {folder && step && <FileControls folder={folder} index={index} step={step}/>}
  </div>;
}

function Reader({file, close}: {file: Reading; close: Close}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const position = useRef<{top: number; center: number} | null>(null);
  function resize(value: number) {
    const viewport = scroller.current;
    const first = viewport?.firstElementChild;
    if (!viewport || !first || zoom === value || value < 40 || value > 240) return;
    // Keep the text at the top of the window in place across zoom levels.
    position.current = {
      top: viewport.scrollTop / (first.getBoundingClientRect().height + 6),
      center: (viewport.scrollLeft + viewport.clientWidth / 2) / viewport.scrollWidth,
    };
    setZoom(value);
  }
  useLayoutEffect(() => {
    const viewport = scroller.current;
    const first = viewport?.firstElementChild;
    if (!viewport || !first || !position.current) return;
    viewport.scrollTop = position.current.top * (first.getBoundingClientRect().height + 6);
    viewport.scrollLeft = position.current.center * viewport.scrollWidth - viewport.clientWidth / 2;
    position.current = null;
  }, [zoom]);
  function go(number: number) {
    const viewport = scroller.current;
    const target = viewport?.children[number - 1];
    if (viewport && target instanceof HTMLElement) {
      viewport.scrollTop = target.offsetTop;
      setPage(number);
    }
  }
  return <div className="desk-window file-reader" data-document={file.id} onKeyDown={event => {
    if (event.target instanceof HTMLSelectElement || event.ctrlKey || event.metaKey || event.altKey) return;
    if (['+', '=', '-', '0'].includes(event.key)) {
      event.preventDefault();
      resize(event.key === '0' ? 100 : zoom + (event.key === '-' ? -20 : 20));
    }
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      go(page + (event.key === 'ArrowRight' ? 1 : -1));
    }
  }}>
    <header>
      <CloseButton label="Close document" close={close}/>
      <h2>{file.name}</h2>
      <div className="page-controls zoom-controls">
        <button type="button" aria-label="Zoom out" disabled={zoom === 40} onClick={() => resize(zoom - 20)}>−</button>
        <button type="button" aria-label="Reset zoom" title="Reset zoom" onClick={() => resize(100)}>{zoom}%</button>
        <button type="button" aria-label="Zoom in" disabled={zoom === 240} onClick={() => resize(zoom + 20)}>+</button>
      </div>
      <div className="page-controls">
        <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => go(page - 1)}>←</button>
        <select aria-label="Page" value={page} onChange={event => go(Number(event.target.value))}>
          {Array.from({length: file.pages}, (_, i) => <option key={i} value={i + 1}>{i + 1} / {file.pages}</option>)}
        </select>
        <button type="button" aria-label="Next page" disabled={page === file.pages} onClick={() => go(page + 1)}>→</button>
      </div>
    </header>
    <div className="reader-pages" ref={scroller} tabIndex={0} role="region" aria-label={file.title} onScroll={event => {
      const viewport = event.currentTarget;
      const second = viewport.children[1];
      if (second instanceof HTMLElement && second.offsetTop > 0) {
        const step = second.getBoundingClientRect().height + 6;
        const midpoint = viewport.scrollTop + Math.min(viewport.clientHeight / 2, step / 2);
        const atEnd = viewport.scrollTop + viewport.clientHeight >= viewport.scrollHeight - 1;
        setPage(atEnd ? file.pages : Math.min(file.pages, Math.floor(midpoint / step) + 1));
      }
    }}>
      {Array.from({length: file.pages}, (_, i) =>
        <img key={i} {...{fetchpriority: i + 1 === page ? 'high' : 'auto'}} {...networkImage(pageImage(file, i + 1))}
          alt={file.title + ', page ' + (i + 1)} width={file.width} height={file.height} style={{width: zoom + '%'}}
          draggable={false} loading={Math.abs(i + 1 - page) <= 1 ? 'eager' : 'lazy'}/>)}
    </div>
  </div>;
}

export function NetworkWindow({item, onClose, initialIndex}: {
  item: NetworkItem; onClose: Close; initialIndex?: number;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const lastThumb = useRef<number | undefined>(initialIndex);
  const folder = item.kind === 'folder' ? item : undefined;
  const direct = !!folder?.files.length && folder.files.every(file => file.kind !== 'sketch');
  const [index, setIndex] = useState(initialIndex ?? (direct ? 0 : -1));
  const selected = folder?.files[index];
  const swipe = useRef<{x: number; y: number} | null>(null);
  const suppressClick = useRef(false);
  function step(delta: number) {
    setIndex(current => folder?.files[current + delta] ? current + delta : current);
  }
  function close() {
    if (selected && !direct) setIndex(-1);
    else onClose();
  }

  useLayoutEffect(() => {
    const el = dialog.current!;
    const main = el.closest('main')!;
    // Match the exact viewport occupied by View One, including Safari's browser insets.
    function align() {
      const box = main.getBoundingClientRect();
      el.style.setProperty('--window-y', window.scrollY + 'px');
      el.style.setProperty('--stage-top', box.top + 'px');
      el.style.setProperty('--stage-left', box.left + 'px');
      el.style.setProperty('--stage-width', box.width + 'px');
      el.style.setProperty('--stage-height', box.height + 'px');
    }
    align();
    el.showModal();
    const observer = new ResizeObserver(align);
    observer.observe(main);
    window.addEventListener('scroll', align, {passive: true});
    window.visualViewport?.addEventListener('resize', align);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', align);
      window.visualViewport?.removeEventListener('resize', align);
      el.close();
    };
  }, []);

  const inPhoto = !!selected;
  useLayoutEffect(() => {
    if (inPhoto) {
      lastThumb.current = index;
      const current = dialog.current;
      if (!current?.contains(document.activeElement) || document.activeElement === current) {
        current?.querySelector<HTMLButtonElement>('.file-photo .file-close')?.focus({preventScroll: true});
      }
    } else if (lastThumb.current !== undefined) {
      const button = grid.current?.children[lastThumb.current];
      if (button instanceof HTMLElement) {
        button.focus({preventScroll: true});
        button.scrollIntoView({block: 'nearest'});
      }
    }
  }, [inPhoto, index]);

  return <dialog ref={dialog} className="network-window" aria-label={item.name} data-view={selected ? 'inside' : item.kind}
    onPointerDown={() => {suppressClick.current = false;}}
    onTouchStart={event => {
      suppressClick.current = false;
      const touch = event.touches[0];
      swipe.current = selected && event.touches.length === 1 ? {x: touch.clientX, y: touch.clientY} : null;
    }}
    onTouchCancel={() => {swipe.current = null;}}
    onTouchEnd={event => {
      const start = swipe.current;
      swipe.current = null;
      if (!start || !selected || event.touches.length || !event.changedTouches.length) return;
      const {clientX, clientY} = event.changedTouches[0];
      const dx = clientX - start.x;
      const dy = clientY - start.y;
      const vertical = Math.abs(dy) > Math.abs(dx);
      const delta = vertical ? dy : dx;
      if (Math.abs(delta) < 10) {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const end = document.elementFromPoint(clientX, clientY);
        const button = target.closest('button');
        if (button) {
          // Some mobile browsers omit the click on a quick tap after a swipe.
          if (event.cancelable && button === end?.closest('button') &&
              button.matches('.photo-controls button, .photo-retry')) {
            event.preventDefault();
            button.click();
          }
          return;
        }
        if (!direct || !end || end.closest('button')) return;
        const frame = event.currentTarget.querySelector('.network-image[data-frame]');
        if (!frame) return;
        if (event.cancelable) event.preventDefault();
        suppressClick.current = true;
        // Extend the photo's top and bottom edges across the whole screen.
        if (!withinPhotoHeight(frame, clientY)) return close();
        const {left, width} = event.currentTarget.getBoundingClientRect();
        step(clientX < left + width / 2 ? -1 : 1);
        return;
      }
      if (Math.abs(delta) < 26 || (vertical && !direct)) return;
      suppressClick.current = true;
      step(delta < 0 ? 1 : -1);
    }}
    onClickCapture={event => {
      if (suppressClick.current && event.detail > 0) {event.preventDefault(); event.stopPropagation();}
      suppressClick.current = false;
    }}
    onCancel={event => {event.preventDefault(); close();}}
    onClick={event => {
      // The centering wrappers cover much more than the visible artwork.
      // Only the file itself, its text and its controls count as inside.
      const target = event.target;
      if (target instanceof Element && !target.closest(
        '.desk-window, .network-image, .preview-title, .photo-controls, .project-heading, .project-copy h2, .project-copy p',
      )) close();
    }}
    onKeyDown={event => {
      if (!selected || event.ctrlKey || event.metaKey || event.altKey ||
          event.target instanceof HTMLVideoElement || event.target instanceof HTMLSelectElement) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' ||
          (direct && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) {
        event.preventDefault();
        step(event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1);
      }
    }}>
    {folder && !direct && <div className="desk-window file-folder" hidden={!!selected}>
      <header><CloseButton label="Close folder" close={onClose}/><h2>{folder.name}</h2></header>
      <div className="desk-contents" ref={grid}>{folder.files.map((file, i) =>
        file.kind === 'sketch' && <FileButton key={file.id} item={file} open={() => setIndex(i)}/>)}</div>
    </div>}
    {selected && <Photo file={selected} folder={folder} index={index} step={step} close={close}/>}
    {(item.kind === 'picture' || item.kind === 'sketch') && <Photo file={item} close={close}/>}
    {item.kind === 'pdf' && <Reader file={item} close={onClose}/>}
    {(item.kind === 'film' || item.kind === 'app') &&
      <NetworkProject file={item} expanded onToggle={onClose}/>}
  </dialog>;
}
