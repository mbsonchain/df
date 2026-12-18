import {useLayoutEffect, useState} from 'react';
import {isRouteErrorResponse, Link, redirect, useLoaderData, useLocation, useNavigate, useRouteError} from 'react-router';
import type {Route} from './+types/network.archive.($slug)';
import {NetworkDesktop} from '~/components/NetworkDesktop';
import {DesertFeed} from '~/components/DesertFeed';
import {NetworkWindow} from '~/components/NetworkWindow';
import {desktopItems, shuffleViewOne, type NetworkItem} from '~/content/network-files';
import {archiveReturnHref, archiveWorks} from '~/content/desert';
import {archiveViewLinks, legacyViewPath} from '~/content/views';
import networkStyles from '~/styles/network-entrance.css?url';
import archiveStyles from '~/styles/network-archive.css?url';

export function links() {
  return [{rel: 'stylesheet', href: networkStyles}, {rel: 'stylesheet', href: archiveStyles}];
}
export {pageMeta as meta} from '~/lib/public-pages';

export function loader({params, request}: Route.LoaderArgs) {
  if (!params.slug || params.slug === 'all') {
    const target = legacyViewPath(request.url, archiveViewLinks);
    if (target) throw redirect(target);
    return {work: null, all: params.slug === 'all'};
  }
  const work = archiveWorks.find(item => item.id === params.slug);
  if (!work) throw new Response('Work not found', {status: 404});
  return {work, all: false};
}

export default function Archive() {
  const {work, all} = useLoaderData<typeof loader>();
  const {state, search} = useLocation();
  const navigate = useNavigate();
  const [order, setOrder] = useState<NetworkItem[]>();
  useLayoutEffect(() => {setOrder(shuffleViewOne());}, []);
  const legacy = new URLSearchParams(search).get('work');
  const [opened, setOpened] = useState<NetworkItem | undefined>(() => desktopItems.find(item =>
    item.kind === 'folder' && item.files.some(file => file.id === legacy)));
  const [deepLink, setDeepLink] = useState(!!opened);
  const desktop = all || (work && state?.fromDesktop);
  const active = work ? desktopItems.find(file => file.id === work.id) : opened;

  function open(item: NetworkItem) {
    if (item.kind === 'film' || item.kind === 'app') {
      void navigate(item.href, {state: {fromDesktop: all, fromArchive: true}, preventScrollReset: true});
    } else {
      setOpened(item);
    }
  }
  function close() {
    if (work) {
      if (state?.fromArchive) void navigate(-1);
      else void navigate(archiveReturnHref(work.id), {replace: true, preventScrollReset: true});
    } else {
      if (deepLink && opened?.kind === 'folder') {
        void navigate({search: '?work=' + encodeURIComponent(opened.id)}, {replace: true, preventScrollReset: true});
      }
      setOpened(undefined);
      setDeepLink(false);
    }
  }

  return <section className="network-page network-archive-page" aria-label="Archive">
    {desktop ? <NetworkDesktop onOpen={open}/> : <DesertFeed order={order} onOpen={open} focusId={work?.id}/>}
    {active && <NetworkWindow key={active.id} item={active} onClose={close}
      initialIndex={deepLink && active.kind === 'folder' ? active.files.findIndex(file => file.id === legacy) : undefined}/>}
  </section>;
}

export function ErrorBoundary() {
  const error = useRouteError();
  return <section className="desert-detail">
    <h1>{isRouteErrorResponse(error) && error.status === 404 ? 'work not found.' : 'this work is temporarily unavailable.'}</h1>
    <Link className="desert-back" to="/network/archive">back to archive</Link>
  </section>;
}
