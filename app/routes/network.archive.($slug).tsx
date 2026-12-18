import {isRouteErrorResponse, Link, redirect, useLoaderData, useLocation, useRouteError} from 'react-router';
import type {Route} from './+types/network.archive.($slug)';
import {NetworkDesktop} from '~/components/NetworkDesktop';
import {DesertFeed} from '~/components/DesertFeed';
import {DesertMedia} from '~/components/DesertMedia';
import {FormalVideo} from '~/components/FormalVideo';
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
  const {state} = useLocation();
  if (!work) return <section className="network-page network-archive-page" aria-label="Archive">
    {all ? <NetworkDesktop/> : <DesertFeed/>}
  </section>;

  return <article className="desert-detail network-work" aria-labelledby="work-title">
    <Link className="desert-back" to={state?.fromDesktop ? archiveViewLinks[1] : archiveReturnHref(work.id)}>← back to archive</Link>
    <div className="desert-meta"><span>{work.location}</span><span>{work.detail}</span></div>
    <div className="network-work-media">
      {work.video
        ? <FormalVideo video={work.video} title={work.title}/>
        : <a className="network-destination-cover" href={work.href} aria-label={work.linkLabel}><DesertMedia item={work}/></a>}
    </div>
    <div className="network-work-copy">
      <h1 id="work-title">{work.title}</h1>
      <p className="desert-description">{work.description}</p>
      <a className="read-link" href={work.href}>{work.linkLabel}</a>
    </div>
  </article>;
}

export function ErrorBoundary() {
  const error = useRouteError();
  return <section className="desert-detail">
    <h1>{isRouteErrorResponse(error) && error.status === 404 ? 'work not found.' : 'this work is temporarily unavailable.'}</h1>
    <Link className="desert-back" to="/network/archive">back to archive</Link>
  </section>;
}
