import {data, redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/network.activate';
import {CollectiveActivation} from '~/components/CollectiveLogin';
import {getCollectiveIdentity} from '~/lib/collective-auth.server';

export function headers() {return {'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer'};}
export function meta() {return [{title: 'Collective invitation — FORMAL'}];}

export async function loader({request, context}: Route.LoaderArgs) {
  const url = new URL(request.url);
  const claim = url.searchParams.get('claim');
  if (claim !== null) {
    if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(claim)) {
      context.session.set('collectiveInvitation', claim);
    }
    url.searchParams.delete('claim');
    return redirect(url.pathname + url.search, {headers: headers()});
  }
  try {
    if (await getCollectiveIdentity(request, context.env)) {
      return redirect('/network/activate/complete', {headers: headers()});
    }
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({status: 'unavailable' as const}, {status: 503, headers: headers()});
  }
  const status = url.searchParams.has('__clerk_ticket')
    ? (url.searchParams.get('__clerk_status') === 'sign_in' ? 'sign-in' : 'sign-up') : 'missing';
  return data({status}, {headers: headers()});
}

export default function CollectiveInvitation() {
  const {status} = useLoaderData<typeof loader>();
  return <section className="sms-policy-page" aria-label="collective invitation">
    {status === 'missing' ? <p>open the invitation sent to your email to set up your account.</p>
      : status === 'unavailable' ? <p>account setup is temporarily unavailable. please try your invitation again later.</p>
      : <CollectiveActivation existingAccount={status === 'sign-in'}/>}
  </section>;
}
