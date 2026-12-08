import {data, isRouteErrorResponse, Link, redirect, useLoaderData, useRouteError} from 'react-router';
import type {Route} from './+types/network.work.$slug';
import {DesertMedia} from '~/components/DesertMedia';
import {FormalVideo} from '~/components/FormalVideo';
import {findWork} from '~/content/network-work.server';
import {getCollectiveAccess} from '~/lib/collective-auth.server';
import networkStyles from '~/styles/network-entrance.css?url';

export function headers() {return {'Cache-Control': 'private, no-store', Vary: 'Cookie'};}
export function links() {return [{rel: 'stylesheet', href: networkStyles}];}

export async function loader({request, context, params}: Route.LoaderArgs) {
  if (await getCollectiveAccess(request, context.env) !== 'member') {
    const next = '/network/work/' + encodeURIComponent(params.slug);
    throw redirect('/network?' + new URLSearchParams({enter: '1', next}), {headers: headers()});
  }
  const work = findWork(params.slug);
  if (!work) throw new Response('Work not found', {status: 404, headers: headers()});
  return data({work}, {headers: headers()});
}

export function meta({data: result}: Route.MetaArgs) {
  return [{title: result ? `${result.work.title} — FORMAL` : 'Network — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];
}

export default function Work() {
  const {work} = useLoaderData<typeof loader>();
  return <article className="desert-detail network-work" aria-labelledby="work-title">
    <Link className="desert-back" to={`/network#offering-${work.id}`}>← back to archive</Link>
    <div className="desert-meta"><span>{work.location}</span><span>{work.kind}</span></div>
    {work.video
      ? <FormalVideo video={work.video} title={work.title}/>
      : <a className="network-destination-cover" href={work.destination.href} aria-label={work.destination.label}><DesertMedia item={work}/></a>}
    <h1 id="work-title">{work.title}</h1>
    <p className="desert-description">{work.description}</p>
    <a className="read-link" href={work.destination.href}>{work.destination.label}</a>
  </article>;
}

export function ErrorBoundary() {
  const error = useRouteError();
  return <section className="desert-detail">
    <h1>{isRouteErrorResponse(error) && error.status === 404 ? 'work not found.' : 'this work is temporarily unavailable.'}</h1>
    <Link className="desert-back" to="/network">back to archive</Link>
  </section>;
}
