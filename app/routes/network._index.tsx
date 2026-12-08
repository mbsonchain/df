import {useEffect, useRef} from 'react';
import {data, redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/network._index';
import {CollectiveAccountSettings, CollectiveSignOut} from '~/components/CollectiveLogin';
import {DesertArchive} from '~/components/DesertArchive';
import {DesertFeed} from '~/components/DesertFeed';
import {listWorks} from '~/content/network-work.server';
import {getCollectiveAccess} from '~/lib/collective-auth.server';
import {safeCollectiveReturnPath} from '~/lib/collective-paths';
import networkStyles from '~/styles/network-entrance.css?url';

export function meta() {return [{title: 'Network — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: networkStyles}];}
export function headers() {return {'Cache-Control': 'private, no-store', Vary: 'Cookie'};}

export async function loader({request, context}: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  const returnTo = safeCollectiveReturnPath(params.get('next'));
  const access = await getCollectiveAccess(request, context.env);
  if (access === 'member' && returnTo !== '/network') {
    throw redirect(returnTo, {headers: headers()});
  }
  return data({
    access,
    works: access === 'member' ? listWorks() : [],
    showLogin: params.get('enter') === '1',
    returnTo,
  }, {headers: headers()});
}

export default function Network() {
  const {access, works, showLogin, returnTo} = useLoaderData<typeof loader>();
  const member = access === 'member';
  const camoRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (member) return;
    const shell = camoRef.current?.closest<HTMLElement>('.site-shell');
    if (!shell) return;
    const mobile = window.matchMedia('(max-width: 760px), (hover: none) and (pointer: coarse)');
    const viewport = window.visualViewport;
    let frame = 0;
    const alignPage = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (viewport && viewport.scale > 1) return;
        // Leave the native page position alone while typing in either dialog.
        if (document.querySelector('.desert-room dialog[open]')) return;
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
  }, [member]);

  if (member) {
    return <section className="network-page network-member-page" aria-label="Member archive">
      <DesertFeed works={works}/>
      <div className="network-session-action"><CollectiveAccountSettings/>{' · '}<CollectiveSignOut/></div>
    </section>;
  }
  return <section ref={camoRef} className="network-page network-view-0 desert-camo" aria-label="Desert FORMAL network">
    <DesertArchive access={access} showLogin={showLogin} returnTo={returnTo}/>
  </section>;
}
