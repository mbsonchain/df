import {redirect, type LoaderFunctionArgs} from 'react-router';
import {DesertArchive} from '~/components/DesertArchive';
import networkStyles from '~/styles/network-entrance.css?url';

export function meta() {return [{title: 'Network — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: networkStyles}];}

export function loader({request}: LoaderFunctionArgs) {
  const view = new URL(request.url).searchParams.get('view');
  if (view === 'formal') return redirect('/network/archive');
  return null;
}

export default function Network() {
  return <section className="network-page network-view-0 desert-camo" aria-label="Desert FORMAL network">
    <DesertArchive/>
  </section>;
}
