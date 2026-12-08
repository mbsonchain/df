import {redirect, type LoaderFunctionArgs} from 'react-router';

export function loader({params}: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const destination = slug === 'carlos' ? '/network' :
    ['note', 'conamore-launch', 'amore-point'].includes(slug) ? '/network/archive' : '/network/archive/' + encodeURIComponent(slug);
  return redirect(destination, {headers: {'Cache-Control': 'private, no-store'}});
}
