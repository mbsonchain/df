import {data, redirect, useLoaderData} from 'react-router';
import type {Route} from './+types/network._index';
import {DesertArchive} from '~/components/DesertArchive';
import {OwnerSecurity} from '~/components/CollectiveLogin';
import {getCollectiveAccess} from '~/lib/collective-auth.server';
import {safeCollectiveReturnPath} from '~/lib/collective-paths';
import networkStyles from '~/styles/network-entrance.css?url';

export function meta() {return [{title: 'Network — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: networkStyles}];}
export function headers() {return {'Cache-Control': 'private, no-store'};}

export async function loader({request, context}: Route.LoaderArgs) {
  const params = new URL(request.url).searchParams;
  if (params.get('view') === 'formal') return redirect('/network/archive', {headers: headers()});
  const returnTo = safeCollectiveReturnPath(params.get('next'));
  const access = await getCollectiveAccess(request, context.env, returnTo.startsWith('/admin/') ? 'staff' : 'archive');
  const showLogin = params.get('enter') === '1';
  if (access === 'member' && showLogin) return redirect(returnTo, {headers: headers()});
  return data({access, returnTo, showLogin}, {headers: headers()});
}

export default function Network() {
  const props = useLoaderData<typeof loader>();
  if (props.showLogin && props.access === 'owner-security') return <OwnerSecurity returnTo={props.returnTo}/>;
  return <section className="network-page network-view-0 desert-camo" aria-label="Desert FORMAL network">
    <DesertArchive key={props.showLogin ? 'login' : 'entrance'} {...props}/>
  </section>;
}
