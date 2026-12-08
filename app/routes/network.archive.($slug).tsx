import {data, isRouteErrorResponse, Link, redirect, useLoaderData, useRouteError} from 'react-router';
import type {Route} from './+types/network.archive.($slug)';
import {DesertFeed} from '~/components/DesertFeed';
import {DesertMedia} from '~/components/DesertMedia';
import {FormalVideo} from '~/components/FormalVideo';
import {archiveWorks} from '~/content/archive.server';
import {archiveReturnHref} from '~/content/desert';
import {getOwnerSessionId} from '~/lib/owner-auth.server';
import {getNativeMemberAccess, nativeMemberMode} from '~/lib/native-member.server';
import {NativeMemberLogout} from '~/components/NativeMemberAccount';
import {getCollectiveAccess} from '~/lib/collective-auth.server';
import {safeCollectiveReturnPath} from '~/lib/collective-paths';
import {CollectiveAccountSettings, CollectiveSignOut} from '~/components/CollectiveLogin';
import networkStyles from '~/styles/network-entrance.css?url';

export function links() {return [{rel: 'stylesheet', href: networkStyles}];}
export function meta({data}: Route.MetaArgs) {
  return [{title: `${data?.work?.title ?? 'Archive'} — FORMAL`}];
}

export function headers() {return {'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow'};}
export async function loader({request, context, params}: Route.LoaderArgs) {
  const access = await getCollectiveAccess(request, context.env);
  if (access !== 'member') {
    const next = safeCollectiveReturnPath(params.slug ? '/network/archive/' + params.slug : '/network/archive');
    return redirect('/network?' + new URLSearchParams({enter: '1', next}), {headers: headers()});
  }
  if (!params.slug) {
    let provider: 'owner' | 'twilio' | 'clerk' = 'clerk';
    if (await getOwnerSessionId(request, context.env)) provider = 'owner';
    else if (nativeMemberMode(context.env) && (!context.env.CLERK_SECRET_KEY || await getNativeMemberAccess(request, context.env) === 'member')) provider = 'twilio';
    return data({work: null, works: archiveWorks, provider}, {headers: headers()});
  }
  const work = archiveWorks.find(item => item.id === params.slug);
  if (!work) throw new Response('Work not found', {status: 404});
  return data({work, works: [], provider: null}, {headers: headers()});
}

export default function Archive() {
  const {work, works, provider} = useLoaderData<typeof loader>();
  if (!work) return <section className="network-page network-archive-page">
    <h1 className="sr-only">FORMAL archive</h1>
    <DesertFeed archiveWorks={works}/>
    <div className="network-session-action">
      {provider === 'owner' ? <Link to="/owner">owner account</Link> : provider === 'twilio' ? <NativeMemberLogout/> : <><CollectiveAccountSettings/> <CollectiveSignOut/></>}
    </div>
  </section>;

  return <article className="desert-detail network-work" aria-labelledby="work-title">
    <Link className="desert-back" to={archiveReturnHref(work.id)}>← back to archive</Link>
    <div className="network-work-media">
      {work.video
        ? <FormalVideo video={work.video} title={work.title}/>
        : <a className="network-destination-cover" href={work.href} aria-label={work.linkLabel}><DesertMedia item={work}/></a>}
    </div>
    <div className="network-work-copy">
      <div className="desert-meta"><span>{work.location}</span><span>{work.detail}</span></div>
      <h1 id="work-title">{work.title}</h1>
      <p className="desert-description">{work.description}</p>
      <a className="read-link" href={work.href}>{work.linkLabel}<span aria-hidden="true">↗</span></a>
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
