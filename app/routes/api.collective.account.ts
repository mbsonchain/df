import type {ActionFunctionArgs} from 'react-router';
import {readCollectiveBody} from '~/lib/collective-json.server';
import {safeCollectiveReturnPath} from '~/lib/collective-paths';
import {nativeMemberAction, nativeMemberMode} from '~/lib/native-member.server';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};
const intents = new Set(['login', 'logout', 'claim-start', 'claim-finish', 'reset-start', 'reset-finish']);
const failure = (status: number, message: string) =>
  Response.json({ok: false, step: 'error', message}, {status, headers: privateHeaders});

export const loader = () => new Response(null, {status: 405, headers: {...privateHeaders, Allow: 'POST'}});
export async function action({request, context}: ActionFunctionArgs) {
  const {env, session} = context;
  if (request.method !== 'POST') return loader();
  if (request.headers.get('Origin') !== new URL(request.url).origin)
    return failure(403, 'The request could not be verified.');
  if (!nativeMemberMode(env)) return failure(404, 'Member sign-in is unavailable here.');
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded')
    return failure(415, 'Use the member sign-in form.');
  let form: URLSearchParams;
  try {
    form = new URLSearchParams(await readCollectiveBody(request));
  } catch (error) {
    return failure(error instanceof Response ? error.status : 400, 'The request could not be read.');
  }
  const intent = form.get('intent') ?? '';
  if (!intents.has(intent)) return failure(400, 'Unknown account action.');
  const storedClaim = session.get('collectiveInvitation');
  try {
    const result = await nativeMemberAction(request, env, {
      intent,
      username: form.get('username') ?? undefined,
      password: form.get('password') ?? undefined,
      phone: form.get('phone') ?? undefined,
      code: form.get('code') ?? undefined,
      claim: intent.startsWith('claim-') && typeof storedClaim === 'string' ? storedClaim : undefined,
    });
    const headers = new Headers(privateHeaders);
    if (result.cookie) headers.append('Set-Cookie', result.cookie);
    let destination: string | undefined;
    if (result.ok && result.step === 'done') {
      if (intent === 'claim-finish' || intent === 'logout') {
        session.unset('collectiveInvitation');
        session.unset('collectiveSetupReady');
      }
      const next = safeCollectiveReturnPath(form.get('next'));
      destination = intent === 'logout' ? '/network' : next.startsWith('/network/archive') ? next : '/network/archive';
    }
    if (request.headers.get('Accept')?.includes('text/html')) {
      const params = new URLSearchParams({enter: '1', next: safeCollectiveReturnPath(form.get('next'))});
      if (intent.startsWith('reset-')) params.set('recover', '1');
      const location = destination ?? (intent.startsWith('claim-') ? '/network/activate' : `/network?${params}`);
      if (!result.ok && result.message) session.set('collectiveAccountFeedback', result.message);
      headers.set('Location', location);
      return new Response(null, {status: 303, headers});
    }
    return Response.json(
      {ok: result.ok, step: result.step, message: result.message, redirect: destination},
      {status: result.status, headers},
    );
  } catch {
    return failure(503, 'Member sign-in is temporarily unavailable. Please try again.');
  }
}
