import {useEffect, useRef} from 'react';
import {redirect, type LoaderFunctionArgs} from 'react-router';
import {DesertArchive} from '~/components/DesertArchive';
import networkStyles from '~/styles/network-entrance.css?url';

export function meta() {return [{title: 'Network — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: networkStyles}];}

export function loader({request}: LoaderFunctionArgs) {
  const view = new URL(request.url).searchParams.get('view');
  if (view === 'formal') return redirect('/network/archive');
  return null;
}

export default function Network() {
  const camoRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const shell = camoRef.current?.closest<HTMLElement>('.site-shell');
    if (!shell) return;
    const mobile = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
    const viewport = window.visualViewport;
    let frame = 0;
    const alignPage = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if ((viewport && viewport.scale > 1) || document.querySelector('.desert-room dialog[open]')) return;
        // As on STRIKEOUT, keep real image pixels above/below the visible page for Safari's bars.
        window.scrollTo({top: mobile.matches ? shell.offsetTop : 0, left: 0, behavior: 'instant'});
      });
    };
    alignPage();
    window.addEventListener('pageshow', alignPage);
    window.addEventListener('resize', alignPage);
    viewport?.addEventListener('resize', alignPage);
    mobile.addEventListener('change', alignPage);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pageshow', alignPage);
      window.removeEventListener('resize', alignPage);
      viewport?.removeEventListener('resize', alignPage);
      mobile.removeEventListener('change', alignPage);
    };
  }, []);

  return <section ref={camoRef} className="network-page network-view-0 desert-camo" aria-label="Desert FORMAL network">
    <DesertArchive/>
  </section>;
}
