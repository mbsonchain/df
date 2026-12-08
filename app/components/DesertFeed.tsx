import {useEffect, useRef, useState, type TouchEvent} from 'react';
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

  return <div className="desert-feed" role="region" aria-label="FORMAL archive" tabIndex={0}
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
        <div className="desert-meta"><span>{work.location}</span><span>{work.detail}</span></div>
        <DesertMedia item={work}/>
        <h2 id={`title-${work.id}`}>{work.title}</h2>
        <p>{work.description}</p>
      </Link>
      {archiveWorks.length > 1 && <div className="desert-steps">
        {([['Previous work', '↑', previous], ['Next work', '↓', next]] as const).map(([label, arrow, destination]) =>
          <Link key={label} to={{search: '?' + workSearch(destination?.id ?? work.id)}} replace preventScrollReset
            aria-label={label} aria-disabled={!destination} tabIndex={destination ? undefined : -1}
            onClick={event => {if (!destination) event.preventDefault();}}>{arrow}</Link>)}
      </div>}
    </article>
    <span className="sr-only" role="status">{work.title}, {index + 1} of {archiveWorks.length}</span>
  </div>;
}
