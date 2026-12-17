import {redirect, type LoaderFunctionArgs} from 'react-router';

export function loader({request}: LoaderFunctionArgs) {
  return redirect('/home' + new URL(request.url).search, 308);
}
