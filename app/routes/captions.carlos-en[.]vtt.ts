import captions from '../../public/captions/carlos-en.vtt?raw';

export function loader() {
  return new Response(captions, {
    headers: {
      'Content-Type': 'text/vtt; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
}
