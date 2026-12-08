import {redirect, type LoaderFunctionArgs} from 'react-router';

const publishedLegacyWorks = new Set(['ghost-town', 'conamore']);

export function loader({params}: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  return redirect(publishedLegacyWorks.has(slug) ? '/network/work/' + slug : '/network', {headers: {'Cache-Control': 'private, no-store'}});
}
