import {useRef, useState} from 'react';
import {locations, type SiteId} from '~/content/site';
import primaryFlower from '~/assets/formal-primary-paper-flower.svg?url';
import {FormalText} from './FormalText';
import {PagedContent} from './PagedContent';

export function RegionalSites({activeId}: {activeId: SiteId | null}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return <div className="regional-sites">
    <button className="edition-flower" type="button" aria-label="View regional sites"
      aria-haspopup="dialog" aria-expanded={open} aria-controls="edition-menu"
      onClick={() => {dialog.current?.showModal(); setOpen(true);}}>
      <img src={primaryFlower} alt="" width="24" height="24"/>
    </button>
    <dialog id="edition-menu" className="edition-menu" ref={dialog}
      onClose={() => setOpen(false)} aria-label="Regional sites">
      <button className="edition-menu-close" type="button" aria-label="Close regional sites" onClick={() => dialog.current?.close()}>×</button>
      <PagedContent>
        <ul className="edition-options">
          {locations.map(site => <li key={site.id} aria-current={site.id === activeId ? 'location' : undefined}>
            <span><FormalText>{site.brand}</FormalText>{site.id === activeId && ' (default)'}</span>
            <small>{site.territory}</small>
          </li>)}
        </ul>
      </PagedContent>
    </dialog>
  </div>;
}
