import {useEffect, useLayoutEffect, useRef, useState} from 'react';
import type {Clipping, Folder, MediaFile, NetworkItem, Reading} from '~/content/network-files';
import {FileButton} from './NetworkDesktop';
import {NetworkProject} from './NetworkProject';
import {canPrefetch, pageImage, prepareImage} from '~/lib/network-images';

type Close = () => void;

function CloseButton({label, close}: {label: string; close: Close}) {
  return <button type="button" className="file-close" aria-label={label} onClick={close}>×</button>;
}

// Only the saved alternating text and highlighted spans enter the reader.
// Keep the type live so it wraps at the visitor's screen width.
function Newsprint({article, close}: {article: Clipping; close: Close}) {
  const [size, setSize] = useState(100);
  return <div className="network-clipping">
    <div className="clipping-bar">
      <CloseButton label="Close folder" close={close}/>
      <span>new hollywood</span>
      <div className="page-controls zoom-controls">
        <button type="button" aria-label="Zoom out" disabled={size === 80} onClick={() => setSize(size - 10)}>−</button>
        <button type="button" aria-label="Reset zoom" onClick={() => setSize(100)}>{size}%</button>
        <button type="button" aria-label="Zoom in" disabled={size === 180} onClick={() => setSize(size + 10)}>+</button>
      </div>
    </div>
    <article key={article.id} tabIndex={0} aria-labelledby="clipping-title" className="clipping-paper">
      <div className="clipping-source">
        <a href={article.url} target="_blank" rel="noopener noreferrer">{article.publisher} ↗</a>
        <span>{article.date}</span>
      </div>
      <div style={{fontSize: size + '%'}}>
        <h2 id="clipping-title">{article.highlighted ? <mark>{article.title}</mark> : article.title}</h2>
        {article.author && <p className="clipping-author">{article.author}</p>}
        {article.paragraphs.map((parts, i) => <p key={i}>
          {parts.map((part, j) => j % 2 ? <mark key={j}>{part}</mark> : part)}
        </p>)}
      </div>
      <footer>excerpt from {article.publisher} / all rights reserved</footer>
    </article>
  </div>;
}

function FileControls({folder, index, displayed, select}: {
  folder: Folder; index: number; displayed: number; select: (n: number) => void;
}) {
  const hasArticles = folder.files.some(entry => entry.kind === 'article');
  const current = displayed + 1 + ' / ' + folder.files.length;
  return <div className="photo-controls">
    <button type="button" aria-label="Previous file" aria-disabled={index === 0} onClick={() => select(index - 1)}>←</button>
    {hasArticles ? <>
      <div className="clipping-links">
        {folder.files.map((entry, n) =>
          <button type="button" key={entry.id} aria-current={index === n ? 'page' : undefined}
            title={entry.title} onClick={() => select(n)}>{entry.name}</button>)}
      </div>
      <select className="clipping-menu" aria-label="Photo and articles" value={index} onChange={event => select(Number(event.target.value))}>
        {folder.files.map((entry, n) => <option key={entry.id} value={n}>
          {entry.kind === 'article' ? entry.name + ' / ' + entry.date : 'portrait + ' + (folder.files.length - 1) + ' articles'}
        </option>)}
      </select>
    </> : <span>{current}</span>}
    <button type="button" aria-label="Next file" aria-disabled={index === folder.files.length - 1} onClick={() => select(index + 1)}>→</button>
  </div>;
}

function Photo({file, close, folder, index = 0, select}: {
  file: MediaFile; close: Close; folder?: Folder; index?: number; select?: (index: number) => void;
}) {
  const swipe = useRef<{x: number; y: number} | null>(null);
  const wheel = useRef({distance: 0, last: 0, turned: false});
  // Keep the previous exposure, orientation and caption together until the
  // requested photo is decoded. Ignore late responses after another swipe.
  const [ready, setReady] = useState({file, index});
  const waiting = file.kind === 'picture' && ready.file.kind === 'picture' && ready.file !== file;
  const shown = waiting ? ready.file : file;
  useEffect(() => {
    if (ready.file === file) return;
    if (!waiting || file.kind !== 'picture') {
      setReady({file, index});
      return;
    }
    let current = true;
    void prepareImage(file.src, 'high').then(() => {
      if (current) setReady({file, index});
    });
    return () => {current = false;};
  }, [file, index, ready.file, waiting]);

  const frame = folder && (shown.kind === 'picture' || shown.kind === 'clip') ? (shown.portrait ? 'portrait' : 'landscape') : undefined;
  const photos = !!frame;
  const previous = folder?.files[index - 1];
  const next = folder?.files[index + 1];

  useEffect(() => {
    // Decode the neighbors while this exposure is on screen.
    if (waiting || !canPrefetch()) return;
    for (const neighbor of [previous, next]) {
      if (neighbor && neighbor.kind !== 'article') {
        void prepareImage(neighbor.kind === 'clip' ? neighbor.poster : neighbor.src);
      }
    }
  }, [previous, next, waiting]);

  return <div className="file-photo" onWheel={event => {
    if (!select || event.ctrlKey || event.target instanceof HTMLVideoElement) return;
    if (!photos && (file.kind !== 'article' || Math.abs(event.deltaX) <= Math.abs(event.deltaY))) return;
    const now = performance.now();
    const gesture = wheel.current;
    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    if (!delta) return;
    if (now - gesture.last > 140 || gesture.distance * delta < 0) {
      gesture.distance = 0;
      gesture.turned = false;
    }
    gesture.last = now;
    gesture.distance += delta * (event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? 100 : 1);
    if (!gesture.turned && Math.abs(gesture.distance) >= 38) {
      gesture.turned = true;
      select(index + Math.sign(gesture.distance));
    }
  }} onTouchStart={event => {
    const touch = event.touches[0];
    swipe.current = event.touches.length === 1 && !(event.target instanceof HTMLVideoElement) ? {x: touch.clientX, y: touch.clientY} : null;
  }} onTouchCancel={() => {swipe.current = null;}} onTouchEnd={event => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || !select || event.touches.length) return;
    const dx = event.changedTouches[0].clientX - start.x;
    const dy = event.changedTouches[0].clientY - start.y;
    if (photos && Math.abs(dy) > Math.max(42, Math.abs(dx))) select(index + (dy < 0 ? 1 : -1));
    else if (Math.abs(dx) > Math.max(42, Math.abs(dy) * 1.3)) select(index + (dx < 0 ? 1 : -1));
  }}>
    {shown.kind === 'article'
      ? <Newsprint article={shown} close={close}/>
      : <figure className="network-preview" aria-busy={waiting}>
        <div className={'network-image network-image-' + shown.kind} data-frame={frame}>
          {shown.kind === 'clip'
            ? <video key={shown.id} controls playsInline preload="metadata" src={shown.src} poster={shown.poster} aria-label={shown.alt}/>
            : <img {...{fetchpriority: 'high'}} data-file={shown.id} src={shown.src} alt={shown.alt} draggable={false}
                className={shown.clockwise ? 'frame-clockwise' : undefined}/>}
          <CloseButton label={photos ? 'Close folder' : folder ? 'Back to ' + folder.name : 'Close photo'} close={close}/>
        </div>
        <figcaption className="preview-title" aria-live="polite">{shown.title}</figcaption>
      </figure>}
    {folder && select && <FileControls folder={folder} index={index} displayed={waiting ? ready.index : index} select={select}/>}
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
        <img key={i} {...{fetchpriority: i + 1 === page ? 'high' : 'auto'}} src={pageImage(file, i + 1)}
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
  function select(n: number) {
    if (folder?.files[n]) {
      lastThumb.current = n;
      setIndex(n);
    }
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
  const reading = selected?.kind === 'article';
  useLayoutEffect(() => {
    if (inPhoto) {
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

  return <dialog ref={dialog} className="network-window" aria-label={item.name} data-view={reading ? 'article' : selected ? 'inside' : item.kind}
    onCancel={event => {event.preventDefault(); close();}}
    onClick={event => {if (event.target === event.currentTarget) close();}}
    onKeyDown={event => {
      if (!selected || event.ctrlKey || event.metaKey || event.altKey ||
          event.target instanceof HTMLVideoElement || event.target instanceof HTMLSelectElement) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' ||
          (!reading && direct && (event.key === 'ArrowUp' || event.key === 'ArrowDown'))) {
        event.preventDefault();
        select(index + (event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1));
      }
    }}>
    {folder && !direct && <div className="desk-window file-folder" hidden={!!selected}>
      <header><CloseButton label="Close folder" close={onClose}/><h2>{folder.name}</h2></header>
      <div className="desk-contents" ref={grid}>{folder.files.map((file, i) =>
        file.kind === 'sketch' && <FileButton key={file.id} item={file} open={() => select(i)}/>)}</div>
    </div>}
    {selected && <Photo file={selected} folder={folder} index={index} select={select} close={close}/>}
    {(item.kind === 'picture' || item.kind === 'sketch') && <Photo file={item} close={close}/>}
    {item.kind === 'pdf' && <Reader file={item} close={onClose}/>}
    {(item.kind === 'film' || item.kind === 'app') &&
      <NetworkProject file={item} expanded onToggle={onClose}/>}
  </dialog>;
}
