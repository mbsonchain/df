import {redirect, type LoaderFunctionArgs} from 'react-router';

// Existing bookmarks and already-open forms still reach the new landing page.
// A method-preserving redirect lets the landing action process a posted form.
export function loader({request}: LoaderFunctionArgs) {
  return redirect('/network/landing' + new URL(request.url).search, 308);
}

export const action = loader;
