import {matchesCollectiveOrigin} from './collective-origin';
import {safeCollectiveReturnPath} from './collective-paths';
import {readCollectiveBody} from './collective-json.server';
import {checkSmsVerification, startSmsVerification, verifySmsConfigured} from './twilio-verify.server';

declare global {
  interface Env {
    FORMAL_IDENTITY_PROVIDER?: string;
    FORMAL_OWNER_USERNAME?: string;
    FORMAL_OWNER_PASSWORD?: string;
    FORMAL_OWNER_PHONE?: string;
    FORMAL_PREVIEW_OWNER_USERNAME?: string;
    FORMAL_PREVIEW_OWNER_PASSWORD?: string;
    FORMAL_PREVIEW_OWNER_PHONE?: string;
  }
}

const cookieName = '__Host-formal-owner';
const challengeLifetime = 5 * 60;
const sessionLifetime = 8 * 60 * 60;
const utf8 = new TextEncoder();
const privateHeaders = {'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow'};
export {privateHeaders as ownerHeaders};

type Ticket = {kind: 'challenge' | 'session'; nonce: string; created: number; expires: number; next: string; verification?: string};

function config(env: Env, requestUrl: string) {
  if (env.FORMAL_IDENTITY_PROVIDER !== 'twilio' || !env.SESSION_SECRET || !verifySmsConfigured(env, requestUrl, 'owner')) return null;
  const origin = new URL(requestUrl).origin;
  const production = ['https://desertformal.com', 'https://www.desertformal.com'].includes(origin);
  if (production && import.meta.env?.VITE_FORMAL_PREVIEW === 'true') return null;
  if (!matchesCollectiveOrigin(requestUrl, production ? env.FORMAL_SITE_ORIGIN : env.FORMAL_VERIFY_PREVIEW_ORIGIN)) return null;
  const username = production ? env.FORMAL_OWNER_USERNAME : env.FORMAL_PREVIEW_OWNER_USERNAME;
  const password = production ? env.FORMAL_OWNER_PASSWORD : env.FORMAL_PREVIEW_OWNER_PASSWORD;
  const phone = production ? env.FORMAL_OWNER_PHONE : env.FORMAL_PREVIEW_OWNER_PHONE;
  if (!username || !password || !phone || !/^\+[1-9]\d{6,14}$/.test(phone)) return null;
  return {origin, username, password, phone, stage: production ? 'production' : 'preview',
    issuer: production ? [env.TWILIO_ACCOUNT_SID, env.TWILIO_VERIFY_SERVICE_SID, env.TWILIO_AUTH_TOKEN, env.TWILIO_API_KEY_SID, env.TWILIO_API_KEY_SECRET] :
      [env.TWILIO_PREVIEW_ACCOUNT_SID, env.TWILIO_PREVIEW_VERIFY_SERVICE_SID, env.TWILIO_PREVIEW_AUTH_TOKEN,
        ...(env.FORMAL_PREVIEW_VERIFY_TRIAL === 'true' ? ['trial-owner-only'] : [])]};
}

export function ownerAuthConfigured(env: Env, requestUrl: string) {return Boolean(config(env, requestUrl));}

type Config = NonNullable<ReturnType<typeof config>>;
const algorithm = {name: 'HMAC', hash: 'SHA-256'};
async function cookieKey(env: Env, settings: Config) {
  const root = await crypto.subtle.importKey('raw', utf8.encode(env.SESSION_SECRET), algorithm, false, ['sign']);
  const binding = JSON.stringify(['formal-owner-v1', settings.origin, settings.stage, settings.username, settings.password, settings.phone, ...settings.issuer]);
  const key = await crypto.subtle.sign('HMAC', root, utf8.encode(binding));
  return crypto.subtle.importKey('raw', key, algorithm, false, ['sign', 'verify']);
}

function encode(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
function decode(value: string) {
  return Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}
function cookieAttributes(seconds: number) {
  return `; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
}

async function makeTicket(key: CryptoKey, kind: Ticket['kind'], next: string, verification?: string) {
  const created = Math.floor(Date.now() / 1000);
  const lifetime = kind === 'challenge' ? challengeLifetime : sessionLifetime;
  const ticket: Ticket = {kind, nonce: crypto.randomUUID(), created, expires: created + lifetime, next, verification};
  const body = encode(utf8.encode(JSON.stringify(ticket)));
  const signature = await crypto.subtle.sign('HMAC', key, utf8.encode(body));
  return cookieName + '=' + body + '.' + encode(new Uint8Array(signature)) + cookieAttributes(lifetime);
}

async function readTicket(request: Request, key: CryptoKey): Promise<Ticket | null> {
  const entries = (request.headers.get('Cookie') || '').split(';').map(value => value.trim()).filter(value => value.startsWith(cookieName + '='));
  if (entries.length !== 1) return null;
  const raw = entries[0].slice(cookieName.length + 1);
  if (raw.length > 2000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(raw)) return null;
  const [body, signature] = raw.split('.');
  try {
    if (!await crypto.subtle.verify('HMAC', key, decode(signature), utf8.encode(body))) return null;
    const ticket = JSON.parse(new TextDecoder().decode(decode(body))) as Ticket;
    if (ticket.kind !== 'challenge' && ticket.kind !== 'session') return null;
    if (ticket.kind === 'challenge' && !/^VE[0-9a-f]{32}$/i.test(ticket.verification || '')) return null;
    const now = Math.floor(Date.now() / 1000);
    const lifetime = ticket.kind === 'challenge' ? challengeLifetime : sessionLifetime;
    return Number.isSafeInteger(ticket.created) && ticket.expires === ticket.created + lifetime && ticket.created <= now && now < ticket.expires ? ticket : null;
  } catch {return null;}
}

export async function getOwnerSessionId(request: Request, env: Env) {
  if (!request.headers.get('Cookie')?.includes(cookieName + '=')) return null;
  const settings = config(env, request.url);
  if (!settings) return null;
  return (await readTicket(request, await cookieKey(env, settings)))?.kind === 'session' ? 'native-owner' : null;
}

function returnPath(raw: string | null) {
  return raw ? safeCollectiveReturnPath(raw) : '/admin/messaging';
}

export async function ownerPage(request: Request, env: Env) {
  const settings = config(env, request.url);
  if (!settings) return {state: 'unconfigured', next: '/admin/messaging'} as const;
  const ticket = await readTicket(request, await cookieKey(env, settings));
  return {state: ticket?.kind ?? 'signin', next: ticket?.next ?? returnPath(new URL(request.url).searchParams.get('next'))} as const;
}

function go(location: string, cookie: string) {
  return new Response(null, {status: 303, headers: {...privateHeaders, Location: location, 'Set-Cookie': cookie}});
}
function error(message: string, status: number) {
  return Response.json({message}, {status, headers: privateHeaders});
}

export async function handleOwnerAction(request: Request, env: Env) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) return error('Request could not be verified.', 403);
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') return error('Invalid sign-in request.', 415);
  const settings = config(env, request.url);
  if (!settings) return error('Owner sign-in is not configured on this site.', 503);
  let fields: URLSearchParams;
  try {fields = new URLSearchParams(await readCollectiveBody(request));}
  catch (failure) {return error('Invalid sign-in request.', failure instanceof Response ? failure.status : 400);}
  const intent = fields.get('intent');
  if (intent === 'logout') return go('/owner', cookieName + '=' + cookieAttributes(0));
  const key = await cookieKey(env, settings);
  if (intent === 'start') {
    // MAC the full pair before comparing. Both fields share the same fixed-size verification path.
    const expected = utf8.encode(JSON.stringify(['credentials', settings.username, settings.password]));
    const supplied = utf8.encode(JSON.stringify(['credentials', fields.get('username'), fields.get('password')]));
    const signature = await crypto.subtle.sign('HMAC', key, expected);
    if (!await crypto.subtle.verify('HMAC', key, signature, supplied)) return error('Check your sign-in details and try again.', 403);
    const verification = await startSmsVerification(env, request, settings.phone, 'owner');
    if (verification.status === 'limited') return error('Too many requests. Try again later.', 429);
    if (verification.status !== 'pending') return error('The verification text could not be sent. Check the owner Verify settings.', 503);
    return go('/owner', await makeTicket(key, 'challenge', returnPath(fields.get('next')), verification.sid));
  }
  if (intent === 'check') {
    const ticket = await readTicket(request, key);
    const code = fields.get('code')?.trim() || '';
    if (ticket?.kind !== 'challenge' || !ticket.verification || !/^\d{4,10}$/.test(code)) return error('Check your code or start a new sign-in.', 403);
    const status = await checkSmsVerification(env, request, settings.phone, ticket.verification, code, 'owner');
    if (status === 'limited') return error('Too many attempts. Try again later.', 429);
    if (status === 'unavailable') return error('Verification is temporarily unavailable.', 503);
    if (status !== 'approved') return error('Check your code or start a new sign-in.', 403);
    return go(ticket.next, await makeTicket(key, 'session', ticket.next));
  }
  return error('Unknown sign-in request.', 400);
}
