import {useState} from 'react';
import {data, Form, Link, redirect, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/network.activate';
import {CollectiveActivation, CollectiveSignOut, VerifyInvitedPhone} from '~/components/CollectiveLogin';
import {NativeMemberAccount} from '~/components/NativeMemberAccount';
import {nativeMemberMode, nativeMemberReady, nativeChallengePurpose} from '~/lib/native-member.server';
import {prepareInvitedPhone, resolveCollectiveIdentity} from '~/lib/collective-auth.server';
import {normalizeCollectivePhone} from '~/lib/collective-phone';
import {getInvitationPhone} from '~/lib/collective-roster.server';
import styles from '~/styles/member-access.module.css';

export function headers() {return {'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer'};}
export function meta() {return [{title: 'Collective invitation — FORMAL'}];}

const invalidInvitation = 'open your latest collective invitation text to set up your account.';
const unavailable = 'account setup is temporarily unavailable. please try your invitation again later.';

export async function loader({request, context}: Route.LoaderArgs) {
  const url = new URL(request.url);
  const incoming = url.searchParams.get('claim');
  if (incoming !== null) {
    context.session.unset('collectiveSetupReady');
    if (/^[0-9a-f]{64}$/.test(incoming)) context.session.set('collectiveInvitation', incoming);
    else context.session.unset('collectiveInvitation');
    return redirect('/network/activate', {headers: headers()});
  }
  try {
    const claim = context.session.get('collectiveInvitation');
    const phone = typeof claim === 'string' ? await getInvitationPhone(context.env, claim) : null;
    if (!phone) return data({status: 'missing' as const}, {status: 403, headers: headers()});
    if (nativeMemberMode(context.env)) {
      if (!nativeMemberReady(context.env, request.url)) return data({status: 'unavailable' as const}, {status: 503, headers: headers()});
      const checking = await nativeChallengePurpose(request, context.env) === 'claim' && url.searchParams.get('code') !== 'new';
      const notice = context.session.get('collectiveAccountFeedback');
      if (notice) context.session.unset('collectiveAccountFeedback');
      return data({status: checking ? 'native-code' as const : 'native-phone' as const, notice: typeof notice === 'string' ? notice : ''}, {headers: headers()});
    }
    const identity = await resolveCollectiveIdentity(request, context.env);
    if (identity) {
      if (identity !== 'restricted') {
        if ('phone' in identity && identity.phone === phone) return redirect('/network/activate/complete', {headers: headers()});
        if ('unverifiedPhone' in identity && identity.unverifiedPhone === phone) return data({status: 'verify-primary' as const}, {headers: headers()});
      }
      return data({status: 'switch' as const}, {headers: headers()});
    }
    const ready = context.session.get('collectiveSetupReady') === claim;
    return data({status: ready ? 'verify' as const : 'phone' as const}, {headers: headers()});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({status: 'unavailable' as const}, {status: 503, headers: headers()});
  }
}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) {
    throw new Response('Request rejected.', {status: 403, headers: headers()});
  }
  if (nativeMemberMode(context.env)) return data({error: 'Use the invitation form to verify your mobile number.'}, {status: 400, headers: headers()});
  try {
    const claim = context.session.get('collectiveInvitation');
    const expected = typeof claim === 'string' ? await getInvitationPhone(context.env, claim) : null;
    const input = (await request.formData()).get('phone');
    const phone = normalizeCollectivePhone(input);
    if (!expected || expected !== phone) {
      return data({error: 'enter the mobile number with its country code from your latest invitation.'}, {status: 403, headers: headers()});
    }
    await prepareInvitedPhone(context.env, expected);
    context.session.set('collectiveSetupReady', claim);
    return data({error: null}, {headers: headers()});
  } catch {
    return data({error: unavailable}, {status: 503, headers: headers()});
  }
}

export default function CollectiveInvitation() {
  const screen = useLoaderData<typeof loader>();
  const {status} = screen;
  const result = useActionData<typeof action>();
  const pending = useNavigation().state !== 'idle';
  const [phone, setPhone] = useState('');
  return <section className={styles.invitation} aria-labelledby="invitation-title">
    <h1 id="invitation-title">collective invitation</h1>
    {status === 'missing' || status === 'unavailable' ? <div className={styles.content}>
        <p>{status === 'missing' ? invalidInvitation : unavailable}</p>
        <Link className={styles.back} to="/network">back to network</Link>
      </div>
      : status === 'native-phone' || status === 'native-code' ? <NativeMemberAccount initial={status === 'native-code' ? 'claim-finish' : 'claim-start'} notice={screen.notice}/>
      : status === 'verify-primary' ? <div className={styles.content}><VerifyInvitedPhone/></div>
      : status === 'switch' ? <div className={styles.content}><p>sign in with the mobile number that received this invitation.</p><CollectiveSignOut returnTo="/network/activate"/></div>
      : status === 'verify' || result?.error === null ? <div className={styles.content}><CollectiveActivation phone={normalizeCollectivePhone(phone) ?? undefined}/></div>
      : <Form method="post" className={'native-member-form ' + styles.form}>
        <p className={styles.instruction}>enter the mobile number that received your invitation.</p>
        <label>mobile number with country code
          <input name="phone" type="tel" autoComplete="tel" placeholder="+1 202 555 0100"
            required maxLength={32} value={phone} onChange={(event) => setPhone(event.target.value)}/>
        </label>
        <div className={styles.actions}><button type="submit" disabled={pending}>{pending ? 'opening…' : 'verify your phone'}</button></div>
        {result?.error && <p role="alert" className={styles.feedback}>{result.error}</p>}
      </Form>}
  </section>;
}
