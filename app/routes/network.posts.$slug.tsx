import type {LoaderFunctionArgs} from 'react-router';

const retired = new Set(['open-country', 'in-the-studio', 'moving-image']);

// Explicitly retire published samples without rendering the old page or its data.
export function loader({params}: LoaderFunctionArgs) {
  const gone = retired.has(params.slug ?? '');
  return new Response(gone ? 'Gone' : 'Not found', {
    status: gone ? 410 : 404,
    headers: {'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex'},
  });
}
