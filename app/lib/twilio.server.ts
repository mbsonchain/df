import {getTwilioAccountStatus} from './twilio-account.server';
import {isProductionSmsOrigin} from './collective-origin';
import {normalizeCollectivePhone, smsSendingCountries, supportsCollectiveSms} from './collective-phone';

declare global {
  interface Env {
    FORMAL_TWILIO_LIVE_SENDS?: string;
    TWILIO_ACCOUNT_SID?: string;
    TWILIO_AUTH_TOKEN?: string;
    TWILIO_API_KEY_SID?: string;
    TWILIO_API_KEY_SECRET?: string;
    TWILIO_MESSAGING_SERVICE_SID?: string;
    TWILIO_RCS_MESSAGING_SERVICE_SID?: string;
  }
}

export type TwilioChannel = 'sms' | 'rcs';
export type TwilioSendResult =
  | {state: 'accepted'; sid: string}
  | {state: 'rejected'; code: string}
  | {state: 'unknown'}
  | {state: 'not-configured'};

const accountSid = /^AC[0-9a-f]{32}$/i;
const serviceSid = /^MG[0-9a-f]{32}$/i;
export const twilioMessageSid = /^(?:SM|MM)[0-9a-f]{32}$/i;
export const twilioDeliveryId = /^[a-f0-9]{64}$/;
export const twilioStatusPath = '/api/twilio/status';
export const twilioInboundPath = '/api/twilio/inbound';

function callbackOrigin(env: Env) {
  try {
    const url = new URL(env.FORMAL_SITE_ORIGIN || '');
    if (url.href !== url.origin + '/' || import.meta.env?.DEV || !isProductionSmsOrigin(url.href)) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function twilioApiCredentials(env: Env) {
  const account = env.TWILIO_ACCOUNT_SID || '';
  if (!accountSid.test(account) || !env.TWILIO_AUTH_TOKEN) return null;
  if (env.TWILIO_API_KEY_SID || env.TWILIO_API_KEY_SECRET) {
    if (!/^SK[0-9a-f]{32}$/i.test(env.TWILIO_API_KEY_SID || '') || !env.TWILIO_API_KEY_SECRET) return null;
    return {account, user: env.TWILIO_API_KEY_SID!, password: env.TWILIO_API_KEY_SECRET};
  }
  return {account, user: account, password: env.TWILIO_AUTH_TOKEN};
}

export function twilioConfiguration(env: Env) {
  const base = env.FORMAL_TWILIO_LIVE_SENDS === 'true' && Boolean(twilioApiCredentials(env) && callbackOrigin(env));
  const sms = base && serviceSid.test(env.TWILIO_MESSAGING_SERVICE_SID || '');
  const rcs = sms && serviceSid.test(env.TWILIO_RCS_MESSAGING_SERVICE_SID || '') &&
    env.TWILIO_RCS_MESSAGING_SERVICE_SID !== env.TWILIO_MESSAGING_SERVICE_SID;
  return {sms, rcs};
}

export async function sendTwilioMessage(
  env: Env,
  input: {phone: string; body: string; channel: TwilioChannel; deliveryId: string},
): Promise<TwilioSendResult> {
  const credentials = twilioApiCredentials(env);
  const origin = callbackOrigin(env);
  if (!credentials || !origin || !twilioConfiguration(env)[input.channel]) return {state: 'not-configured'};
  const phone = normalizeCollectivePhone(input.phone);
  if (!phone || !supportsCollectiveSms(phone, smsSendingCountries(env))) return {state: 'rejected', code: 'unsupported-recipient'};
  if (!twilioDeliveryId.test(input.deliveryId) || !input.body.trim() || Array.from(input.body).length > 1600) {
    return {state: 'rejected', code: 'invalid-message'};
  }
  try {
    if (await getTwilioAccountStatus(env) !== 'full') return {state: 'not-configured'};
  } catch {
    return {state: 'not-configured'};
  }
  const callback = new URL(twilioStatusPath, origin);
  callback.searchParams.set('id', input.deliveryId);
  // An unprefixed E.164 To lets Twilio choose RCS and fall back to SMS within the configured service.
  const body = new URLSearchParams({
    MessagingServiceSid: input.channel === 'rcs' ? env.TWILIO_RCS_MESSAGING_SERVICE_SID! : env.TWILIO_MESSAGING_SERVICE_SID!,
    To: phone, Body: input.body, StatusCallback: callback.href,
  });

  // Messages create has no caller-supplied idempotency key. A timeout, server error, or
  // unreadable success may already have sent the text; the signed callback can reconcile it.
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${credentials.account}/Messages.json`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: {Authorization: 'Basic ' + btoa(credentials.user + ':' + credentials.password)},
      body,
    });
    const payload: unknown = await response.json().catch(() => null);
    const data = payload && typeof payload === 'object' ? payload as Record<string, unknown> : null;
    if (response.status === 201 && typeof data?.sid === 'string' && twilioMessageSid.test(data.sid)) {
      return {state: 'accepted', sid: data.sid};
    }
    if (response.status >= 400 && response.status < 500 && response.status !== 408) {
      const code = typeof data?.code === 'number' && Number.isSafeInteger(data.code) ? String(data.code) : 'http-' + response.status;
      return {state: 'rejected', code};
    }
  } catch {
    // The operator must reconcile an ambiguous send before issuing a new one.
  }
  return {state: 'unknown'};
}

function reject(status: number) {
  return new Response(null, {status, headers: {'Cache-Control': 'no-store', ...(status === 405 ? {Allow: 'POST'} : {})}});
}

async function readForm(request: Request) {
  const limit = 64 * 1024;
  if (Number(request.headers.get('content-length')) > limit) throw reject(413);
  const reader = request.body?.getReader();
  if (!reader) throw reject(400);
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        void reader.cancel().catch(() => undefined);
        throw reject(413);
      }
      text += decoder.decode(value, {stream: true});
    }
    return new URLSearchParams(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export async function verifiedTwilioForm(env: Env, request: Request, path: string) {
  if (request.method !== 'POST') throw reject(405);
  const origin = callbackOrigin(env);
  if (!origin || !env.TWILIO_AUTH_TOKEN || !accountSid.test(env.TWILIO_ACCOUNT_SID || '')) throw reject(503);
  const url = new URL(request.url);
  if (url.origin !== origin || url.pathname !== path) throw reject(403);
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') throw reject(415);
  const signature = request.headers.get('X-Twilio-Signature') || '';
  if (!/^[A-Za-z0-9+/]{27}=$/.test(signature)) throw reject(403);
  const form = await readForm(request);
  // Twilio signs the exact URL (including the encoded query), then the sorted name/value pairs.
  // Keep unknown provider fields in the signature, including distinct repeated values.
  const keys = [...new Set(form.keys())].sort();
  let data = request.url;
  for (const key of keys) {
    for (const value of [...new Set(form.getAll(key))].sort()) data += key + value;
  }
  const encoder = new TextEncoder();
  const signingKey = await crypto.subtle.importKey('raw', encoder.encode(env.TWILIO_AUTH_TOKEN), {name: 'HMAC', hash: 'SHA-1'}, false, ['verify']);
  const signed = await crypto.subtle.verify('HMAC', signingKey, Uint8Array.from(atob(signature), char => char.charCodeAt(0)), encoder.encode(data));
  if (!signed || form.get('AccountSid') !== env.TWILIO_ACCOUNT_SID) throw reject(403);
  return form;
}

export function trustedTwilioService(env: Env, form: URLSearchParams) {
  const service = form.get('MessagingServiceSid');
  return Boolean(service && serviceSid.test(service) && [env.TWILIO_MESSAGING_SERVICE_SID, env.TWILIO_RCS_MESSAGING_SERVICE_SID].includes(service));
}
