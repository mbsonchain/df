import {useEffect, useRef} from 'react';
import {Link, useLocation, useNavigationType} from 'react-router';
import type {ArchiveWork} from '~/content/desert';
import {DesertMedia} from './DesertMedia';

const returnKey = 'formal:network:last-work';

function scrollToOffering(region: HTMLDivElement | null, index: number, behavior: ScrollBehavior) {
  const entry = region?.children.item(index);
  if (!region || !(entry instanceof HTMLElement)) return;
  region.scrollTo({
    top: entry.getBoundingClientRect().top - region.getBoundingClientRect().top + region.scrollTop,
    behavior,
  });
}

function rememberOffering(id: string) {
  try {window.sessionStorage.setItem(returnKey, id);} catch { /* Links also carry a return anchor. */ }
}

export function DesertFeed({archiveWorks}: {archiveWorks: readonly ArchiveWork[]}) {
  const feed = useRef<HTMLDivElement>(null);
  const {hash} = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    let id = hash.startsWith('#offering-') ? hash.slice('#offering-'.length) : '';
    if (!id && navigationType === 'POP') {
      try {id = window.sessionStorage.getItem(returnKey) || '';} catch { /* Start at the first card. */ }
    }
    const index = archiveWorks.findIndex(item => item.id === id);
    if (index < 0) return;
    const frame = requestAnimationFrame(() => scrollToOffering(feed.current, index, 'instant'));
    return () => cancelAnimationFrame(frame);
  }, [archiveWorks, hash, navigationType]);

  function goTo(index: number) {
    scrollToOffering(feed.current, index, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
  }

  return <div className="desert-feed" ref={feed} role="region" aria-label="FORMAL archive" tabIndex={0}>
    {archiveWorks.map((item, index) => <article className="desert-entry" id={`offering-${item.id}`} key={item.id} aria-labelledby={`title-${item.id}`}>
      <Link to={`/network/archive/${item.id}`} className="desert-content desert-card-link" aria-labelledby={`title-${item.id}`} onClick={() => rememberOffering(item.id)}>
        <div className="desert-meta"><span>{item.location}</span><span>{item.detail}</span></div>
        <DesertMedia item={item}/>
        <h2 id={`title-${item.id}`}>{item.title}</h2>
        <p>{item.description}</p>
      </Link>
      {archiveWorks.length > 1 && <div className="desert-steps">
        <button type="button" aria-label="Previous work" disabled={index === 0} onClick={() => goTo(index - 1)}>↑</button>
        <button type="button" aria-label="Next work" disabled={index === archiveWorks.length - 1} onClick={() => goTo(index + 1)}>↓</button>
      </div>}
    </article>)}
  </div>;
}
