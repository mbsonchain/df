import {useEffect, useLayoutEffect, useRef, useState, type PointerEvent} from 'react';
import {Link, useLocation, useSearchParams} from 'react-router';
import {networkFiles, topLevelId, type NetworkItem, type OpenFile} from '~/content/network-files';
import {NetworkPhoto} from './NetworkPhoto';
import {NetworkProject} from './NetworkProject';
import {networkImage, prepareFile} from '~/lib/network-images';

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
      onPointerEnter={event => {if (event.pointerType === 'mouse') prepareFile(file);}}
      onFocus={event => {if (event.currentTarget.matches(':focus-visible')) prepareFile(file);}}>
      <span className="network-folder-art" aria-hidden="true"><span className="desk-folder"/></span>
      <span id={'title-' + file.id} className="preview-title">{file.name}</span>
    </button>;
  }
  if (file.kind === 'pdf') {
    return <button type="button" className="network-preview" aria-haspopup="dialog" onClick={() => onOpen(file)}
      onPointerEnter={event => {if (event.pointerType === 'mouse') prepareFile(file);}}
      onFocus={event => {if (event.currentTarget.matches(':focus-visible')) prepareFile(file);}}>
      <span className="network-image network-image-pdf">
        <img {...priority} {...networkImage(file.src)} alt="" loading={loading} draggable={false}/>
      </span>
      <span id={'title-' + file.id} className="preview-title">{file.title}</span>
    </button>;
  }
  return <figure className="network-preview">
    <div className={'network-image network-image-' + file.kind}>
      {distance <= 1 ? <NetworkPhoto file={file} active={distance === 0}/>
        : <span data-file={file.id} aria-hidden="true"/>}
    </div>
    <figcaption className="preview-title" id={'title-' + file.id}>{file.title}</figcaption>
  </figure>;
}

export function DesertFeed({onOpen, focusId, order}: {
  onOpen: OpenFile; focusId?: string; order?: NetworkItem[];
}) {
  const {hash} = useLocation();
  const [params] = useSearchParams();
  const files = order ?? networkFiles;
  const feed = useRef<HTMLDivElement>(null);
  const pointer = useRef<{id: number; x: number; y: number} | null>(null);
  const swiped = useRef(false);
  const target = topLevelId(focusId || params.get('work') || (hash.startsWith('#offering-') ? hash.slice(10) : ''));
  const [current, setCurrent] = useState(target);
  const index = Math.max(0, files.findIndex(work => work.id === current));
  const active = files[index];

  // Only jump for direct links or a newly mounted list. Native swipes update
  // local state without any router revalidation or asynchronous scroll reset.
  useLayoutEffect(() => {
    if (!order || !feed.current || !target) return;
    const position = order.findIndex(work => work.id === target);
    if (position >= 0) {
      setCurrent(target);
      scrollToWork(feed.current, position, 'instant');
    }
  }, [order, target]);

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
    };
  }, []);

  function workSearch(id: string) {
    const search = new URLSearchParams(params);
    search.set('work', id);
    return search;
  }

  function trackPosition() {
    const region = feed.current;
    if (!region?.clientHeight || !order || focusId) return;
    const work = order[Math.round(region.scrollTop / region.clientHeight)];
    if (work) setCurrent(work.id);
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
    if (Math.abs(dx) < 26 || Math.abs(dx) <= Math.abs(event.clientY - start.y)) return;
    swiped.current = true;
    turnPage(event.currentTarget, dx < 0 ? 1 : -1);
  }

  return <div ref={feed} className="desert-feed" role="region" aria-roledescription="carousel" aria-label="FORMAL archive" tabIndex={0}
    onScroll={trackPosition} onPointerDown={startSwipe} onPointerUp={endSwipe} onPointerCancel={() => {pointer.current = null;}}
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
    {(order ?? [active]).map((work, position) => {
      const cardIndex = order ? position : index;
      const previous = files[cardIndex - 1];
      const next = files[cardIndex + 1];
      return <article key={work.id} className="desert-entry" data-kind={work.kind} id={`offering-${work.id}`} aria-labelledby={`title-${work.id}`}>
        <FilePreview file={work} distance={Math.abs(index - cardIndex)} onOpen={onOpen}/>
        {files.length > 1 && <div className="desert-steps">
          {([['Previous work', '↑', previous], ['Next work', '↓', next]] as const).map(([label, arrow, destination]) =>
            <Link key={label} to={{search: '?' + workSearch(destination?.id ?? work.id)}} replace preventScrollReset
              aria-label={label} aria-disabled={!destination} tabIndex={destination ? undefined : -1}
              onClick={event => {
                if (destination && (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)) return;
                event.preventDefault();
                if (destination && feed.current) scrollToWork(feed.current, files.indexOf(destination), 'instant');
              }}>{arrow}</Link>)}
        </div>}
      </article>;
    })}
    <span className="sr-only" role="status">{active.kind === 'folder' ? active.name : active.title}, {index + 1} of {files.length}</span>
  </div>;
}
