const maxPayloadBytes = 8192;

export async function readCollectiveJson(request: Request) {
  if (!request.body) throw new Response('Missing JSON body.', {status: 400});
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let json = '';
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxPayloadBytes) {
        void reader.cancel();
        throw new Response('Application payload is too large.', {status: 413});
      }
      json += decoder.decode(value, {stream: true});
    }
    return JSON.parse(json + decoder.decode()) as unknown;
  } finally {
    reader.releaseLock();
  }
}
