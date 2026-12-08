import {data, redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/network._index';
import {DesertArchive} from '~/components/DesertArchive';
import {OwnerSecurity} from '~/components/CollectiveLogin';
import {getCollectiveAccess} from '~/lib/collective-auth.server';
import {nativeChallengePurpose, nativeMemberMode, nativeMemberLoginReady} from '~/lib/native-member.server';
import {ownerAuthConfigured} from '~/lib/owner-auth.server';
import {safeCollectiveReturnPath} from '~/lib/collective-paths';
import networkStyles from '~/styles/network-entrance.css?url';
import applicationStyles from '~/styles/collective-application.css?url';

export function meta() {return [{title: 'Network — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: networkStyles}, {rel: 'stylesheet', href: applicationStyles}];}
export function headers() {return {'Cache-Control': 'private, no-store'};}

export async function loader({request, context}: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  if (params.get('view') === 'formal') return redirect('/network/archive', {headers: headers()});
  const returnTo = safeCollectiveReturnPath(params.get('next'));
  const access = await getCollectiveAccess(request, context.env, returnTo.startsWith('/admin/') ? 'staff' : 'archive');
  const showLogin = params.get('enter') === '1';
  if (access === 'member' && showLogin) return redirect(returnTo, {headers: headers()});
  const staffLogin = returnTo.startsWith('/admin/');
  if (showLogin && staffLogin && nativeMemberMode(context.env) && ownerAuthConfigured(context.env, request.url)) {
    return redirect('/owner?' + new URLSearchParams({next: returnTo}), {headers: headers()});
  }
  const nativeAccount = !staffLogin && nativeMemberMode(context.env);
  const nativeReady = nativeAccount && nativeMemberLoginReady(context.env, request.url);
  const hasRecoveryCode = nativeReady && await nativeChallengePurpose(request, context.env) === 'reset';
  const recovery = params.get('recover');
  const accountStep = hasRecoveryCode && recovery !== 'new' && recovery !== 'cancel' ? 'reset-finish' as const
    : recovery === '1' || recovery === 'new' ? 'reset-start' as const : 'login' as const;
  const notice = context.session.get('collectiveAccountFeedback');
  if (notice) context.session.unset('collectiveAccountFeedback');
  return data({access, returnTo, showLogin, nativeAccount, nativeReady, accountStep, notice: typeof notice === 'string' ? notice : ''}, {headers: headers()});
}

export default function Network() {
  const props = useLoaderData<typeof loader>();
  if (props.showLogin && props.access === 'owner-security') return <OwnerSecurity returnTo={props.returnTo}/>;
  return <section className="network-page network-view-0 desert-camo" aria-label="Desert FORMAL network">
    <DesertArchive key={props.showLogin ? 'login' : 'entrance'} {...props}/>
  </section>;
}
