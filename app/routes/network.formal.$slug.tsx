import {redirect, type LoaderFunctionArgs} from 'react-router';

export function loader({params}: LoaderFunctionArgs) {
  if (params.slug === 'carlos') return redirect('/network');
  return redirect('/network/work/' + encodeURIComponent(params.slug ?? ''), {headers: {'Cache-Control': 'private, no-store'}});
}
