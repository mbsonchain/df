import {redirect, type LoaderFunctionArgs} from 'react-router';

import {retiredOfferingIds} from '~/content/desert';

// Keep links to the earlier desert feed working after its move to FORMAL.
export function loader({params, request}: LoaderFunctionArgs) {
  if (retiredOfferingIds.has(params.slug ?? '')) return redirect('/network?view=formal');
  const search = new URL(request.url).search;
  return redirect(`/network/formal/${encodeURIComponent(params.slug ?? '')}${search}`, 302);
}
