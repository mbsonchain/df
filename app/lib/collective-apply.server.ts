import {collectiveSmsConsentVersion, marketingConsentVersion, normalizeMemberInputPhone, smsSendingCountries, supportsCollectiveSms} from './collective-phone';
import {readCollectiveBody} from './collective-json.server';
import {isProductionSmsOrigin, matchesCollectiveOrigin} from './collective-origin';
import {shopifyRosterConfigured} from './collective-shopify-config';

type Submit = (env: Env, phone: string, visitorKey: string, marketing: boolean) => Promise<boolean>;

export function applicationConfig(env: Env, requestUrl: string) {
  const canonical = matchesCollectiveOrigin(requestUrl, env.FORMAL_SITE_ORIGIN);
  return {
    applicationReady: Boolean(canonical && shopifyRosterConfigured(env) && env.SESSION_SECRET),
    smsCountries: smsSendingCountries(env),
    legacySignup: isProductionSmsOrigin(requestUrl) && (!env.FORMAL_SITE_ORIGIN || isProductionSmsOrigin(env.FORMAL_SITE_ORIGIN)),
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
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  const nativeForm = new URL(request.url).pathname === '/join' && type === 'application/x-www-form-urlencoded';
  if (!nativeForm && type !== 'application/json') return new Response(null, {status: 415, headers});
  if (!applicationConfig(env, request.url).applicationReady) return new Response(null, {status: 503, headers});
  let body: unknown;
  try {
    const input = await readCollectiveBody(request);
    if (nativeForm) {
      const form = new URLSearchParams(input);
      body = {phone: form.get('phone'), consentVersion: form.get('consentVersion'), applicationSmsConsent: form.get('applicationSmsConsent') === 'on',
        marketing: form.get('marketing') === 'on', marketingConsentVersion: form.get('marketingConsentVersion')};
    } else body = JSON.parse(input);
  } catch (error) { return new Response(null, {status: error instanceof Response ? error.status : 400, headers}); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return new Response(null, {status: 422, headers});
  const fields = body as Record<string, unknown>;
  const countries = smsSendingCountries(env);
  const phone = normalizeMemberInputPhone(fields.phone, countries);
  if (!phone || !supportsCollectiveSms(phone, countries) || fields.consentVersion !== collectiveSmsConsentVersion || fields.applicationSmsConsent !== true ||
      typeof fields.marketing !== 'boolean' || (fields.marketing && fields.marketingConsentVersion !== marketingConsentVersion)) {
    return new Response(null, {status: 422, headers});
  }
  try {
    const accepted = await submit(env, phone, await visitorKey(request, env.SESSION_SECRET), fields.marketing);
    return new Response(null, {status: accepted ? 204 : 429, headers});
  } catch {
    return new Response(null, {status: 503, headers});
  }
}
