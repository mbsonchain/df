import {collectiveSmsConsentVersion, normalizeCollectivePhone, smsSendingCountries} from './collective-phone';
import {readCollectiveJson} from './collective-json.server';
import {collectiveProductionList, isProductionSmsOrigin, isVerifiedProductionList} from './collective-sms';
import {shopifyRosterConfigured} from './collective-shopify-config';

declare global {
  interface Env {
    PUBLIC_KLAVIYO_APPLICATION_LIST_ID?: string;
    PUBLIC_KLAVIYO_TEST_LIST_ID?: string;
  }
}

type Submit = (env: Env, phone: string, visitorKey: string) => Promise<boolean>;

function validListId(value?: string) {
  return value && /^[a-zA-Z0-9]{6,32}$/.test(value) ? value : null;
}

export function applicationConfig(env: Env, requestUrl: string) {
  const production = isProductionSmsOrigin(requestUrl)
    && (!env.FORMAL_SITE_ORIGIN || isProductionSmsOrigin(env.FORMAL_SITE_ORIGIN));
  const liveList = validListId(env.PUBLIC_KLAVIYO_APPLICATION_LIST_ID) ?? collectiveProductionList;
  const testList = validListId(env.PUBLIC_KLAVIYO_TEST_LIST_ID);
  const separateTestList = testList && !isVerifiedProductionList(testList)
    && testList.toLowerCase() !== liveList.toLowerCase() ? testList : null;
  return {
    applicationReady: Boolean(shopifyRosterConfigured(env) && env.SESSION_SECRET),
    smsListId: production ? liveList : separateTestList,
    smsCountries: smsSendingCountries(env),
  };
}

// Oxygen sets this header at its edge. Unknown buyers share a bucket rather than trusting a client-supplied forwarding header.
async function visitorKey(request: Request, secret: string) {
  const ip = request.headers.get('oxygen-buyer-ip') || 'unknown';
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  const day = new Date().toISOString().slice(0, 10);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(`formal-application/${day}/${ip}`));
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function applyForCollective(request: Request, env: Env, submit: Submit): Promise<Response> {
  const headers = {'Cache-Control': 'private, no-store'};
  if (request.method !== 'POST') return new Response(null, {status: 405, headers: {...headers, Allow: 'GET, POST'}});
  if (request.headers.get('Origin') !== new URL(request.url).origin) return new Response(null, {status: 403, headers});
  if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return new Response(null, {status: 415, headers});
  }
  if (!applicationConfig(env, request.url).applicationReady) return new Response(null, {status: 503, headers});
  let body: unknown;
  try { body = await readCollectiveJson(request); }
  catch (error) { return new Response(null, {status: error instanceof Response ? error.status : 400, headers}); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return new Response(null, {status: 422, headers});
  const fields = body as Record<string, unknown>;
  const phone = normalizeCollectivePhone(fields.phone);
  if (!phone || fields.consentVersion !== collectiveSmsConsentVersion || fields.applicationSmsConsent !== true) {
    return new Response(null, {status: 422, headers});
  }
  try {
    const accepted = await submit(env, phone, await visitorKey(request, env.SESSION_SECRET));
    return new Response(null, {status: accepted ? 204 : 429, headers});
  } catch {
    return new Response(null, {status: 503, headers});
  }
}
