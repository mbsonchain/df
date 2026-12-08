import {readCollectiveJson} from './collective-json.server';

// A flow on the completed-application segment supplies this client-independent signal.
const applicationForm = 'T9ERha';
const noStore = {'Cache-Control': 'private, no-store'};

declare global {
  interface Env {
    KLAVIYO_APPLICATION_WEBHOOK_SECRET?: string;
    KLAVIYO_PRIVATE_API_KEY?: string;
  }
}

type Application = {email: string; klaviyoProfileId: string};
type RecordApplication = (env: Env, applicant: Application) => Promise<void>;

function reply(status: number, message?: string) {
  return new Response(message, {status, headers: noStore});
}

async function validAuthorization(header: string | null, secret: string) {
  if (!header?.startsWith('Bearer ') || header.length > 1024) return false;
  const encoder = new TextEncoder();
  const [presented, expected] = await Promise.all([header.slice(7), secret].map(value =>
    crypto.subtle.digest('SHA-256', encoder.encode(value)).then(hash => new Uint8Array(hash)),
  ));
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= presented[i] ^ expected[i];
  return difference === 0;
}

export async function receiveKlaviyoApplication(request: Request, env: Env, record: RecordApplication) {
  if (request.method !== 'POST') {
    return new Response(null, {status: 405, headers: {...noStore, Allow: 'POST'}});
  }
  const secret = env.KLAVIYO_APPLICATION_WEBHOOK_SECRET;
  if (!secret || secret.length < 32) return reply(503, 'Application intake is unavailable.');
  if (!await validAuthorization(request.headers.get('Authorization'), secret)) return reply(401, 'Unauthorized.');
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return reply(415, 'Use application/json.');
  }
  let incoming: unknown;
  try {
    incoming = await readCollectiveJson(request);
  } catch (error) {
    return error instanceof Response ? error : reply(400, 'Invalid JSON body.');
  }
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return reply(422, 'Invalid application.');
  const {form, email, profileId} = incoming as Record<string, unknown>;
  if (form !== applicationForm || typeof email !== 'string' || email.length > 254 ||
      !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(email.trim()) ||
      typeof profileId !== 'string' || !/^[A-Za-z0-9]{6,32}$/.test(profileId)) {
    return reply(422, 'Missing or invalid application fields.');
  }
  try {
    await record(env, {email: email.trim().toLowerCase(), klaviyoProfileId: profileId});
    return reply(204);
  } catch {
    // Leave delivery unsuccessful so Klaviyo retries a transient roster failure.
    return reply(503, 'Application intake is temporarily unavailable.');
  }
}

type Decision = {email: string; decision: 'approved' | 'declined'; changeId: string};

export async function publishKlaviyoDecision(env: Env, {email, decision, changeId}: Decision): Promise<'queued' | 'not-configured'> {
  if (!env.KLAVIYO_PRIVATE_API_KEY) return 'not-configured';
  const response = await fetch('https://a.klaviyo.com/api/events', {
    method: 'POST', redirect: 'error',
    headers: {
      Authorization: `Klaviyo-API-Key ${env.KLAVIYO_PRIVATE_API_KEY}`,
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
      revision: '2026-04-15',
    },
    body: JSON.stringify({data: {type: 'event', attributes: {
      metric: {data: {type: 'metric', attributes: {name: 'FORMAL collective application reviewed'}}},
      profile: {data: {type: 'profile', attributes: {email}}},
      properties: {decision},
      unique_id: changeId,
    }}}),
  });
  if (response.status !== 202) throw new Error('Klaviyo did not accept the decision notice.');
  return 'queued';
}
