import {data, Form, redirect, useActionData, useNavigation} from 'react-router';
import type {Route} from './+types/network.activate_.complete';
import {CollectiveSignOut} from '~/components/CollectiveLogin';
import {getCollectiveIdentity} from '~/lib/collective-auth.server';
import {redeemMembership} from '~/lib/collective-roster.server';

export function headers() {return {'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer'};}
export function meta() {return [{title: 'Activate your membership — FORMAL'}];}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new Response('Request rejected.', {status: 403, headers: headers()});
  }
  try {
    const identity = await getCollectiveIdentity(request, context.env);
    if (!identity) return redirect('/network?enter=1&next=/network/activate/complete', {headers: headers()});
    const claim = context.session.get('collectiveInvitation');
    // A user returning with an existing account can carry the invitation in their signed storefront session.
    const accepted = await redeemMembership(context.env, {...identity, invitationKey: typeof claim === 'string' ? claim : identity.invitationKey});
    if (accepted) {
      context.session.unset('collectiveInvitation');
      return redirect('/network', {status: 303, headers: headers()});
    }
    return data({error: 'this invitation is no longer available for this account. open your latest invitation or contact the collective.'}, {status: 403, headers: headers()});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({error: 'activation is temporarily unavailable. please try again.'}, {status: 503, headers: headers()});
  }
}

export default function CompleteInvitation() {
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== 'idle';
  return <section className="sms-policy-page">
    <h1>activate your membership</h1>
    <Form method="post">
      <button type="submit" disabled={pending}>{pending ? 'opening…' : 'enter the network'}</button>
    </Form>
    {result && <p role="status">{result.error}</p>}
    <CollectiveSignOut/>
  </section>;
}
