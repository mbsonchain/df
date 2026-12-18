import {useEffect, useLayoutEffect, useRef, useState, type PointerEvent} from 'react';
import {Link, useLocation, useNavigationType, useSearchParams} from 'react-router';
import {networkFiles, topLevelId, type NetworkItem, type OpenFile} from '~/content/network-files';
import {NetworkProject} from './NetworkProject';
import {networkImage, prepareFile} from '~/lib/network-images';

const returnKey = 'formal:network:last-work';

function scrollToWork(feed: HTMLDivElement, index: number, behavior: ScrollBehavior) {
  const entry = feed.children[index];
  if (entry instanceof HTMLElement && entry.tagName === 'ARTICLE') {
    feed.scrollTo({top: entry.offsetTop, behavior});
  }
}

function turnPage(feed: HTMLDivElement, direction: number) {
  const index = Math.round(feed.scrollTop / feed.clientHeight) + direction;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  scrollToWork(feed, index, reduced ? 'instant' : 'smooth');
}

function FilePreview({file, onOpen, distance}: {file: NetworkItem; onOpen: OpenFile; distance: number}) {
  const loading = distance <= 1 ? 'eager' : 'lazy';
  const priority = {fetchpriority: distance === 0 ? 'high' : 'auto'};
  if ('href' in file) {
    return <NetworkProject file={file} expanded={false} active={distance === 0} onToggle={() => onOpen(file)}/>;
  }
  if (file.kind === 'folder') {
    return <button type="button" className="network-preview" aria-haspopup="dialog" onClick={() => onOpen(file)}
      onPointerEnter={() => prepareFile(file)} onFocus={() => prepareFile(file)}>
      <span className="network-folder-art" aria-hidden="true"><span className="desk-folder"/></span>
      <span id={'title-' + file.id} className="preview-title">{file.name}</span>
    </button>;
  }
  if (file.kind === 'pdf') {
    return <button type="button" className="network-preview" aria-haspopup="dialog" onClick={() => onOpen(file)}
      onPointerEnter={() => prepareFile(file)} onFocus={() => prepareFile(file)}>
      <span className="network-image network-image-pdf">
        <img {...priority} {...networkImage(file.src)} alt="" loading={loading} draggable={false}/>
      </span>
      <span id={'title-' + file.id} className="preview-title">{file.title}</span>
    </button>;
  }
  return <figure className="network-preview">
    <div className={'network-image network-image-' + file.kind}>
      <img {...priority} data-file={file.id} {...networkImage(file.src)} alt={file.alt} loading={loading} draggable={false}/>
    </div>
    <figcaption className="preview-title" id={'title-' + file.id}>{file.title}</figcaption>
  </figure>;
}

export function DesertFeed({onOpen, focusId}: {onOpen: OpenFile; focusId?: string}) {
  const {hash, state} = useLocation();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const [returnId, setReturnId] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const feed = useRef<HTMLDivElement>(null);
  const pointer = useRef<{id: number; x: number; y: number} | null>(null);
  const swiped = useRef(false);
  const settleTimer = useRef<number>();

  useLayoutEffect(() => {
    // The view switch carries the current file in history so both URLs stay clean.
    let id = hash.startsWith('#offering-') ? hash.slice('#offering-'.length) : state?.archiveWork ?? '';
    if (!id && navigationType === 'POP') {
      try {id = sessionStorage.getItem(returnKey) || '';} catch { /* Use the first work. */ }
    }
    setReturnId(id);
    setHydrated(true);
  }, [hash, navigationType, state]);

  const selected = topLevelId(focusId || params.get('work') || returnId);
  const index = Math.max(0, networkFiles.findIndex(work => work.id === selected));
  const active = networkFiles[index];

  useLayoutEffect(() => {
    if (hydrated && feed.current) scrollToWork(feed.current, index, 'instant');
  }, [hydrated, index]);

  useEffect(() => {
    const region = feed.current;
    if (!region) return;
    // Vertical wheels and touchscreens scroll the snap list natively. Translate a
    // sideways trackpad gesture into one page turn, including its momentum tail.
    let last = 0;
    let distance = 0;
    let turned = false;
    function wheel(event: WheelEvent) {
      if (!region || event.ctrlKey || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      event.preventDefault();
      const now = performance.now();
      if (now - last > 180 || Math.sign(distance) !== Math.sign(event.deltaX)) {
        distance = 0;
        turned = false;
      }
      last = now;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? region.clientWidth : 1;
      distance += event.deltaX * unit;
      if (!turned && Math.abs(distance) >= 40) {
        turned = true;
        turnPage(region, Math.sign(distance));
      }
    }
    region.addEventListener('wheel', wheel, {passive: false});
    return () => {
      region.removeEventListener('wheel', wheel);
      window.clearTimeout(settleTimer.current);
    };
  }, []);

  function workSearch(id: string) {
    const search = new URLSearchParams(params);
    search.set('work', id);
    return search;
  }

  function settle() {
    window.clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(() => {
      const region = feed.current;
      if (!region || !hydrated || focusId || document.querySelector('.network-window[open]')) return;
      const position = Math.round(region.scrollTop / region.clientHeight);
      const work = networkFiles[position];
      const entry = region.children[position];
      if (entry instanceof HTMLElement && Math.abs(region.scrollTop - entry.offsetTop) <= 1 && work && work.id !== active.id) {
        setParams(workSearch(work.id), {replace: true, preventScrollReset: true});
      }
    }, 140);
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    swiped.current = false;
    pointer.current = event.isPrimary && event.button === 0
      ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
    if (pointer.current && event.target instanceof Element) event.target.setPointerCapture(event.pointerId);
  }

  function endSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = pointer.current;
    pointer.current = null;
    if (!start || start.id !== event.pointerId || (window.visualViewport?.scale ?? 1) > 1) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(event.clientY - start.y)) return;
    swiped.current = true;
    turnPage(event.currentTarget, dx < 0 ? 1 : -1);
  }

  return <div ref={feed} className="desert-feed" role="region" aria-roledescription="carousel" aria-label="FORMAL archive" tabIndex={0}
    onScroll={settle} onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => {pointer.current = null;}}
    onDragStart={event => event.preventDefault()}
    onClickCapture={event => {
      if (swiped.current && event.detail > 0) {event.preventDefault(); event.stopPropagation();}
      swiped.current = false;
    }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const forward = event.key === 'ArrowDown' || event.key === 'ArrowRight';
      if (forward || event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
        event.preventDefault();
        turnPage(event.currentTarget, forward ? 1 : -1);
      }
    }}>
    {(hydrated ? networkFiles : [active]).map((work, position) => {
      const cardIndex = hydrated ? position : index;
      const previous = networkFiles[cardIndex - 1];
      const next = networkFiles[cardIndex + 1];
      return <article key={work.id} className="desert-entry" data-kind={work.kind} id={`offering-${work.id}`} aria-labelledby={`title-${work.id}`}>
        <FilePreview file={work} distance={Math.abs(index - cardIndex)} onOpen={file => {
          window.clearTimeout(settleTimer.current);
          try {sessionStorage.setItem(returnKey, file.id);} catch { /* Optional scroll restoration. */ }
          onOpen(file);
        }}/>
        {networkFiles.length > 1 && <div className="desert-steps">
          {([['Previous work', '↑', previous], ['Next work', '↓', next]] as const).map(([label, arrow, destination]) =>
            <Link key={label} to={{search: '?' + workSearch(destination?.id ?? work.id)}} replace preventScrollReset
              aria-label={label} aria-disabled={!destination} tabIndex={destination ? undefined : -1}
              onClick={event => {if (!destination) event.preventDefault();}}>{arrow}</Link>)}
        </div>}
      </article>;
    })}
    <span className="sr-only" role="status">{active.kind === 'folder' ? active.name : active.title}, {index + 1} of {networkFiles.length}</span>
  </div>;
}
