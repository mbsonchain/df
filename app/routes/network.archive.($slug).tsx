import {isRouteErrorResponse, Link, useLoaderData, useRouteError} from 'react-router';
import type {Route} from './+types/network.archive.($slug)';
import {DesertFeed} from '~/components/DesertFeed';
import {DesertMedia} from '~/components/DesertMedia';
import {FormalVideo} from '~/components/FormalVideo';
import {archiveReturnHref, archiveWorks} from '~/content/desert';
import networkStyles from '~/styles/network-entrance.css?url';

export function links() {return [{rel: 'stylesheet', href: networkStyles}];}
export function meta({data}: Route.MetaArgs) {
  return [{title: `${data?.work?.title ?? 'Archive'} — FORMAL`}];
}

export function loader({params}: Route.LoaderArgs) {
  if (!params.slug) return {work: null};
  const work = archiveWorks.find(item => item.id === params.slug);
  if (!work) throw new Response('Work not found', {status: 404});
  return {work};
}

export default function Archive() {
  const {work} = useLoaderData<typeof loader>();
  if (!work) return <section className="network-page network-archive-page" aria-label="Archive"><DesertFeed/></section>;

  return <article className="desert-detail network-work" aria-labelledby="work-title">
    <Link className="desert-back" to={archiveReturnHref(work.id)}>← back to archive</Link>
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
