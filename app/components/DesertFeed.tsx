import {useEffect, useRef, useState, type TouchEvent, type WheelEvent} from 'react';
import {Link, useLocation, useNavigationType, useSearchParams} from 'react-router';
import type {ArchiveWork} from '~/content/desert';
import {DesertMedia} from './DesertMedia';

const returnKey = 'formal:network:last-work';

export function DesertFeed({archiveWorks}: {archiveWorks: readonly ArchiveWork[]}) {
  const {hash} = useLocation();
  const navigationType = useNavigationType();
  const [params, setParams] = useSearchParams();
  const [returnId, setReturnId] = useState('');
  const touch = useRef<{x: number; y: number} | null>(null);
  const swiped = useRef(false);
  const wheel = useRef({last: 0, distance: 0, turned: false});

  useEffect(() => {
    let id = hash.startsWith('#offering-') ? hash.slice('#offering-'.length) : '';
    if (!id && navigationType === 'POP') {
      try {id = sessionStorage.getItem(returnKey) || '';} catch { /* Use the first work. */ }
    }
    setReturnId(id);
  }, [hash, navigationType]);

  const selected = params.get('work') || returnId;
  const index = Math.max(0, archiveWorks.findIndex(work => work.id === selected));
  const work = archiveWorks[index];
  const previous = archiveWorks[index - 1];
  const next = archiveWorks[index + 1];

  function workSearch(id: string) {
    const search = new URLSearchParams(params);
    search.set('work', id);
    return search;
  }

  function selectWork(id: string | undefined) {
    if (id) setParams(workSearch(id), {replace: true, preventScrollReset: true});
  }

  function turnWithWheel(event: WheelEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const gesture = wheel.current;
    const now = performance.now();
    if (now - gesture.last > 160 || Math.sign(gesture.distance) !== Math.sign(event.deltaY)) {
      gesture.distance = 0;
      gesture.turned = false;
    }
    gesture.last = now;
    if (gesture.turned) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? event.currentTarget.clientHeight : 1;
    gesture.distance += event.deltaY * unit;
    if (Math.abs(gesture.distance) >= 40) {
      gesture.turned = true;
      selectWork(gesture.distance > 0 ? next?.id : previous?.id);
    }
  }

  function startSwipe(event: TouchEvent) {
    swiped.current = false;
    const point = event.touches[0];
    touch.current = event.touches.length === 1 ? {x: point.clientX, y: point.clientY} : null;
  }

  function endSwipe(event: TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start || event.touches.length || (window.visualViewport?.scale ?? 1) > 1) return;
    const point = event.changedTouches[0];
    const dy = point.clientY - start.y;
    if (Math.abs(dy) < 48 || Math.abs(dy) < Math.abs(point.clientX - start.x) * 1.5) return;
    swiped.current = true;
    selectWork(dy < 0 ? next?.id : previous?.id);
  }

  if (!work) return <p role="status">the archive is empty.</p>;

  // The labelled carousel itself accepts focus so keyboard users can browse works with the arrow keys.
  // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex
  return <div className="desert-feed" role="region" aria-roledescription="carousel" aria-label="FORMAL archive" tabIndex={0}
    onWheel={turnWithWheel}
    onPointerDown={event => {if (event.pointerType !== 'touch') swiped.current = false;}}
    onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => {touch.current = null;}}
    onClickCapture={event => {
      if (swiped.current && event.detail > 0) {event.preventDefault(); event.stopPropagation();}
      swiped.current = false;
    }}
    onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        selectWork(event.key === 'ArrowDown' ? next?.id : previous?.id);
      }
    }}>
    <article className="desert-entry" id={`offering-${work.id}`} aria-labelledby={`title-${work.id}`}>
      <Link to={`/network/archive/${work.id}`} className="desert-content desert-card-link" aria-labelledby={`title-${work.id}`} onClick={() => {
        try {sessionStorage.setItem(returnKey, work.id);} catch { /* The detail also has a return anchor. */ }
      }}>
        <DesertMedia item={work}/>
        <div className="desert-caption">
          <div className="desert-meta"><span>{work.location}</span><span>{work.detail}</span></div>
          <h2 id={`title-${work.id}`}>{work.title}</h2>
          <p>{work.description}</p>
          <span className="desert-open" aria-hidden="true">→</span>
        </div>
      </Link>
      {archiveWorks.length > 1 && <nav className="desert-steps" aria-label="Browse works">
        <Link to={{search: '?' + workSearch(previous?.id ?? work.id)}} replace preventScrollReset
          aria-label="Previous work" aria-disabled={!previous} tabIndex={previous ? undefined : -1}
          onClick={event => {if (!previous) event.preventDefault();}}>↑</Link>
        <span aria-hidden="true">{index + 1} / {archiveWorks.length}</span>
        <Link to={{search: '?' + workSearch(next?.id ?? work.id)}} replace preventScrollReset
          aria-label="Next work" aria-disabled={!next} tabIndex={next ? undefined : -1}
          onClick={event => {if (!next) event.preventDefault();}}>↓</Link>
      </nav>}
    </article>
    <span className="sr-only" role="status">{work.title}, {index + 1} of {archiveWorks.length}</span>
  </div>;
}
