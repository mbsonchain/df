import {useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode} from 'react';
import {useLocation} from 'react-router';

type Pages = {count: number; travel: number; height: number};

const initialPages: Pages = {count: 1, travel: 0, height: 0};

function pageStride(height: number) {
  // Repeat a few lines between pages so a line split at an edge can be read in full.
  return Math.max(1, height - Math.min(42, height / 4));
}

function pageOffset(index: number, pages: Pages) {
  return Math.round(Math.min(index * pageStride(pages.height), pages.travel));
}

function pageContaining(target: EventTarget | null, story: HTMLElement | null, pages: Pages, current: number) {
  const last = pages.count - 1;
  if (!last || !story || !(target instanceof Element) || !story.contains(target)) return current;
  const offset = pageOffset(current, pages);
  const bounds = target.getBoundingClientRect();
  const top = bounds.top - story.getBoundingClientRect().top;
  const bottom = top + bounds.height;
  if (top >= offset && bottom <= offset + pages.height) return current;

  // The final page overlaps its predecessor if less than a full page remains.
  if (bottom > pages.travel && top >= pages.travel) return last;
  const step = pageStride(pages.height);
  const first = Math.max(0, Math.ceil((bottom - pages.height) / step));
  const final = Math.min(last, Math.floor(top / step));
  const closest = Math.round((top + Math.min(bounds.height - pages.height, 0) / 2) / step);
  const next = first <= final ? Math.max(first, Math.min(final, closest)) : closest;
  return Math.max(0, Math.min(last, next));
}

export function PagedContent({children}: {children: ReactNode}) {
  const root = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const viewportId = useId();
  const [pages, setPages] = useState(initialPages);
  const {pathname, search} = useLocation();
  const searchParams = new URLSearchParams(search);
  const requested = Number(searchParams.get('contentPage'));
  const entry = Number.isSafeInteger(requested) ? Math.min(999, Math.max(0, requested - 1)) : 0;
  const [page, setPage] = useState(entry);
  const entryPage = useRef(entry);

  function pageHref(index: number) {
    const params = new URLSearchParams(search);
    if (index) params.set('contentPage', String(index + 1));
    else params.delete('contentPage');
    return pathname + (params.size ? '?' + params : '');
  }

  useEffect(() => {
    const frame = root.current;
    const stage = viewport.current;
    const story = content.current;
    if (!frame || !stage || !story) return;

    function measure() {
      if (!frame || !stage || !story) return;
      const fullHeight = Math.max(story.offsetHeight, story.scrollHeight);
      const height = stage.clientHeight;
      if (!height) return;
      const travel = fullHeight > frame.clientHeight + 1 ? Math.max(0, fullHeight - height) : 0;
      const count = 1 + Math.ceil(travel / pageStride(height));
      const next = {height, travel, count};
      setPages(old => old.height === height && old.travel === travel && old.count === count ? old : next);
      // A new control row changes the available height. Clamp the requested page after it appears.
      if (!travel || stage.clientHeight < frame.clientHeight) {
        const requestedEntry = entryPage.current;
        entryPage.current = -1;
        setPage(old => pageContaining(document.activeElement, story, next, Math.min(requestedEntry >= 0 ? requestedEntry : old, count - 1)));
      }
    }

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(stage);
    observer.observe(story);
    return () => observer.disconnect();
  }, []);

  const last = pages.count - 1;
  const active = Math.min(page, last);
  const offset = pageOffset(active, pages);

  function reveal(target: EventTarget | null) {
    setPage(current => pageContaining(target, content.current, pages, current));
  }

  function handleKeys(event: KeyboardEvent<HTMLElement>) {
    if (!last || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (!(event.target instanceof Element) || event.target.closest('input, textarea, select, [contenteditable], [role="slider"], video, audio')) return;
    const destinations: Record<string, number> = {PageUp: active - 1, PageDown: active + 1, Home: 0, End: last};
    if (!(event.key in destinations)) return;
    event.preventDefault();
    // A link or button on the previous page must not keep invisible keyboard focus.
    viewport.current?.focus({preventScroll: true});
    setPage(Math.max(0, Math.min(last, destinations[event.key])));
  }

  return (
    <div className="paged-content" ref={root}
      style={entry ? {'--requested-page': entry} as CSSProperties : undefined}>
      {/* This reading region accepts keyboard paging even when all of its text is plain. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div className="paged-content-viewport" id={viewportId} ref={viewport}
        role="region" aria-label="Page content" onKeyDown={handleKeys}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={last ? 0 : -1}
        onFocusCapture={event => reveal(event.target)} onInvalidCapture={event => reveal(event.target)}>
        <div className="paged-content-document" ref={content}
          style={offset ? {transform: `translateY(-${offset}px)`} : undefined}>
          {children}
        </div>
      </div>
      <noscript><nav className="paged-content-controls" aria-label="Content pages">
        {entry > 0 && <a href={pageHref(entry - 1)} rel="nofollow">previous</a>}
        {entry < 999 && <a href={pageHref(entry + 1)} rel="nofollow">next</a>}
      </nav></noscript>
      {last > 0 && <nav className="paged-content-controls" aria-label="Content pages">
        <button type="button" onKeyDown={handleKeys} aria-controls={viewportId} aria-disabled={active === 0}
          onClick={() => setPage(Math.max(0, active - 1))}>previous</button>
        <span role="status" aria-atomic="true">page {active + 1} of {pages.count}</span>
        <button type="button" onKeyDown={handleKeys} aria-controls={viewportId} aria-disabled={active === last}
          onClick={() => setPage(Math.min(last, active + 1))}>next</button>
      </nav>}
    </div>
  );
}
