import {Link, redirect, useLoaderData, isRouteErrorResponse, useRouteError} from 'react-router';
import type {LoaderFunctionArgs, MetaFunction} from 'react-router';
import {archiveReturnHref, archiveWorks, desertOfferings, retiredOfferingIds} from '~/content/desert';
import {DesertMedia} from '~/components/DesertMedia';

export function loader({params}: LoaderFunctionArgs) {
  if (retiredOfferingIds.has(params.slug ?? '')) throw redirect('/network?view=formal');
  const offering = desertOfferings.find(item => item.id === params.slug);
  if (!offering) throw new Response('Offering not found', {status: 404});
  return {offering};
}

export const meta: MetaFunction<typeof loader> = ({data}) => [
  {title: data ? `${data.offering.title} — FORMAL` : 'FORMAL'},
];

export default function FormalOffering() {
  const {offering} = useLoaderData<typeof loader>();
  const archived = archiveWorks.some(work => work.id === offering.id);
  return <article className="desert-detail" aria-labelledby="offering-title">
    <Link className="desert-back" to={archived ? archiveReturnHref(offering.id) : `/network?view=formal#offering-${offering.id}`}>← back to {archived ? 'archive' : 'FORMAL'}</Link>
    <div className="desert-meta"><span>{offering.location}</span><span>{offering.detail}</span></div>
    <DesertMedia item={offering} detail/>
    <h1 id="offering-title">{offering.title}</h1>
    <p className="desert-description">{offering.description}</p>
    {offering.href ? <a className="read-link" href={offering.href}>open {offering.title} →</a> : null}
  </article>;
}

export function ErrorBoundary() {
  const error = useRouteError();
  return <article className="desert-detail">
    <Link className="desert-back" to="/network?view=formal">← back to FORMAL</Link>
    <h1>{isRouteErrorResponse(error) && error.status === 404 ? 'offering not found.' : 'this offering is temporarily unavailable.'}</h1>
  </article>;
}
