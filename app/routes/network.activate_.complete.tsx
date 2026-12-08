import {data, Form, redirect, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/network.activate_.complete';
import {CollectiveSignOut} from '~/components/CollectiveLogin';
import {nativeMemberMode} from '~/lib/native-member.server';
import {getCollectiveIdentity} from '~/lib/collective-auth.server';
import {getInvitationPhone, redeemMembership} from '~/lib/collective-roster.server';
import styles from '~/styles/member-access.module.css';

export function headers() {return {'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer'};}
export function meta() {return [{title: 'Activate your membership — FORMAL'}];}

export async function loader({request, context}: Route.LoaderArgs) {
  if (nativeMemberMode(context.env)) return redirect('/network/activate', {headers: headers()});
  try {
    const claim = context.session.get('collectiveInvitation');
    const phone = typeof claim === 'string' ? await getInvitationPhone(context.env, claim) : null;
    if (!phone) return redirect('/network/activate', {headers: headers()});
    const identity = await getCollectiveIdentity(request, context.env);
    if (identity?.phone !== phone) return redirect('/network/activate', {headers: headers()});
    return data({ready: true}, {headers: headers()});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({ready: false}, {status: 503, headers: headers()});
  }
}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new Response('Request rejected.', {status: 403, headers: headers()});
  }
  if (nativeMemberMode(context.env)) return redirect('/network/activate', {headers: headers()});
  try {
    const claim = context.session.get('collectiveInvitation');
    const identity = await getCollectiveIdentity(request, context.env);
    if (!identity || typeof claim !== 'string') return redirect('/network/activate', {headers: headers()});
    const accepted = await redeemMembership(context.env, {...identity, invitationKey: claim});
    if (accepted) {
      context.session.unset('collectiveInvitation');
      context.session.unset('collectiveSetupReady');
      return redirect('/network/archive', {status: 303, headers: headers()});
    }
    return data({error: 'this invitation is no longer available for this account. open your latest invitation text.'}, {status: 403, headers: headers()});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({error: 'activation is temporarily unavailable. please try again.'}, {status: 503, headers: headers()});
  }
}

export default function CompleteInvitation() {
  const result = useActionData<typeof action>();
  const {ready} = useLoaderData<typeof loader>();
  const pending = useNavigation().state !== 'idle';
  return <section className={styles.invitation} aria-labelledby="invitation-title">
    <h1 id="invitation-title">collective invitation</h1>
    <div className={styles.content}>
      {ready ? <Form method="post" className={styles.actions}>
        <button type="submit" disabled={pending}>{pending ? 'opening…' : 'enter the network'}</button>
      </Form> : <p role="status">activation is temporarily unavailable. please try again.</p>}
      {result && <p role="alert" className={styles.feedback}>{result.error}</p>}
      <CollectiveSignOut returnTo="/network/activate"/>
    </div>
  </section>;
}
