import {isProductionSmsOrigin, matchesCollectiveOrigin} from './collective-origin';
import {normalizeCollectivePhone, smsSendingCountries, supportsCollectiveSms} from './collective-phone';
import {twilioApiCredentials} from './twilio.server';
import {getTwilioAccountStatus} from './twilio-account.server';
import {isPrivateTrialOwnerPreview, reserveTrialOwnerAttempt} from './trial-owner-attempts.server';

declare global {
  interface Env {
    TWILIO_VERIFY_SERVICE_SID?: string;
    FORMAL_VERIFY_PREVIEW_ORIGIN?: string;
    TWILIO_PREVIEW_VERIFY_SERVICE_SID?: string;
    TWILIO_PREVIEW_ACCOUNT_SID?: string;
    TWILIO_PREVIEW_AUTH_TOKEN?: string;
  }
}

type Purpose = 'member' | 'owner';
type Configuration = {account: string; user: string; password: string; service: string; trialOwner: boolean};
type Failure = 'invalid' | 'limited' | 'unavailable';
type Started = {status: 'pending'; sid: string} | {status: Failure};
type Challenge = {phone: string; sid?: string};
const serviceSid = /^VA[\da-fA-F]{32}$/;
const verificationSid = /^VE[\da-fA-F]{32}$/;

function configuration(env: Env, requestUrl: string, purpose: Purpose): Configuration | null {
  if (import.meta.env?.DEV) return null;
  const trialOwner = env.FORMAL_PREVIEW_VERIFY_TRIAL === 'true';
  if (trialOwner && (purpose !== 'owner' || !isPrivateTrialOwnerPreview(env, requestUrl))) return null;
  if (import.meta.env?.VITE_FORMAL_PREVIEW === 'true') {
    if (!matchesCollectiveOrigin(requestUrl, env.FORMAL_VERIFY_PREVIEW_ORIGIN)) return null;
    const host = new URL(requestUrl).hostname;
    if (host === 'desertformal.com' || host === 'www.desertformal.com') return null;
    const account = env.TWILIO_PREVIEW_ACCOUNT_SID;
    const service = env.TWILIO_PREVIEW_VERIFY_SERVICE_SID;
    const password = env.TWILIO_PREVIEW_AUTH_TOKEN;
    // Never inherit a production binding in an immutable preview, including on misconfiguration.
    if (!account || !/^AC[\da-fA-F]{32}$/.test(account) || !service || !serviceSid.test(service) || !password ||
      account.toLowerCase() === env.TWILIO_ACCOUNT_SID?.toLowerCase() ||
      service.toLowerCase() === env.TWILIO_VERIFY_SERVICE_SID?.toLowerCase() || password === env.TWILIO_AUTH_TOKEN) return null;
    return {account, user: account, password, service, trialOwner};
  }
  if (trialOwner || !isProductionSmsOrigin(requestUrl) || !matchesCollectiveOrigin(requestUrl, env.FORMAL_SITE_ORIGIN)) return null;
  const credentials = twilioApiCredentials(env);
  const service = env.TWILIO_VERIFY_SERVICE_SID;
  return credentials && service && serviceSid.test(service) ? {...credentials, service, trialOwner: false} : null;
}

export function verifySmsConfigured(env: Env, requestUrl: string, purpose: Purpose = 'member') {
  return Boolean(configuration(env, requestUrl, purpose));
}

function forSubmission(env: Env, request: Request, purpose: Purpose) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) return null;
  const config = configuration(env, request.url, purpose);
  if (config?.trialOwner && !['/owner', '/owner.data'].includes(new URL(request.url).pathname)) return null;
  return config;
}

function destination(env: Env, rawPhone: string) {
  const phone = normalizeCollectivePhone(rawPhone);
  return phone && supportsCollectiveSms(phone, smsSendingCountries(env)) ? phone : null;
}

function authorization(config: Configuration) {
  return {Authorization: 'Basic ' + btoa(config.user + ':' + config.password)};
}

const approvedOwnerLimits = new WeakMap<Env, {service: string; account: string; until: number}>();

async function rateLimitRows(config: Configuration, path: string, key: 'rate_limits' | 'buckets') {
  const response = await fetch(`https://verify.twilio.com/v2/Services/${config.service}/RateLimits${path}?PageSize=1000`, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(6000), headers: authorization(config),
  });
  if (!response.ok) return [];
  const data = await response.json() as Record<string, unknown> | null;
  const rows = data?.[key];
  if (!Array.isArray(rows)) return [];
  return rows.filter((row): row is Record<string, unknown> => !!row && typeof row === 'object' &&
    'account_sid' in row && row.account_sid === config.account && 'service_sid' in row && row.service_sid === config.service);
}

async function ownerRateLimited(env: Env, config: Configuration) {
  const cached = approvedOwnerLimits.get(env);
  if (cached?.account === config.account && cached.service === config.service && cached.until > Date.now()) return true;
  try {
    const rules = await rateLimitRows(config, '', 'rate_limits');
    const rule = rules.find(row => row.unique_name === 'formal_owner');
    if (!rule || typeof rule.sid !== 'string' || !/^RK[\da-fA-F]{32}$/.test(rule.sid)) return false;
    const rows = await rateLimitRows(config, '/' + rule.sid + '/Buckets', 'buckets');
    // Equal or stricter limits are usable. One strict daily bucket can also meet the short limit.
    const capped = (max: number, seconds: number) => rows.some(row => row.rate_limit_sid === rule.sid &&
      typeof row.max === 'number' && Number.isInteger(row.max) && row.max > 0 && row.max <= max &&
      typeof row.interval === 'number' && row.interval >= seconds);
    if (!capped(3, 600) || !capped(8, 86400)) return false;
    approvedOwnerLimits.set(env, {account: config.account, service: config.service, until: Date.now() + 30_000});
    return true;
  } catch {
    return false;
  }
}

async function submit(config: Configuration, path: 'Verifications' | 'VerificationCheck', fields: URLSearchParams) {
  try {
    const response = await fetch(`https://verify.twilio.com/v2/Services/${config.service}/${path}`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
      headers: authorization(config),
      body: fields,
    });
    const data: unknown = await response.json().catch(() => null);
    const record = data && typeof data === 'object' && !Array.isArray(data) ? data as Record<string, unknown> : null;
    if (response.status === 429 || (typeof record?.code === 'number' && [20429, 60202, 60203, 60245].includes(record.code))) {
      return {error: 'limited'} as const;
    }
    if (response.status === 404 && path === 'VerificationCheck') return {error: 'invalid'} as const;
    if (![200, 201].includes(response.status) || !record) return {error: 'unavailable'} as const;
    return {record} as const;
  } catch {
    // An ambiguous start can already have sent an SMS; do not retry an outbound provider operation.
    return {error: 'unavailable'} as const;
  }
}

function bound(record: Record<string, unknown>, config: Configuration, challenge: Challenge) {
  return record.account_sid === config.account && record.service_sid === config.service && record.channel === 'sms' &&
    record.to === challenge.phone && typeof record.sid === 'string' && verificationSid.test(record.sid) &&
    (!challenge.sid || record.sid === challenge.sid);
}

// A trial cannot accept programmable RateLimits or a VerificationSid in its check request.
// Reserve a durable, globally shared owner attempt and verify account type on each operation.
// An upgraded account must switch to an independently configured full Verify service.
async function authorizeTrialOwner(env: Env, request: Request, config: Configuration, phone: string, action: 'start' | 'check'): Promise<Failure | null> {
  if (phone !== normalizeCollectivePhone(env.FORMAL_PREVIEW_OWNER_PHONE)) return 'invalid';
  try {
    const budget = await reserveTrialOwnerAttempt(env, request, action);
    if (budget !== 'ok') return budget;
    const account = await getTwilioAccountStatus({...env, TWILIO_ACCOUNT_SID: config.account, TWILIO_AUTH_TOKEN: config.password}, true);
    return account === 'trial' ? null : 'unavailable';
  } catch {
    return 'unavailable';
  }
}

// Routes authorize the owner, invitation, or existing member before calling this method.
// A member start already holds its durable per-phone and per-visitor attempt reservations.
export async function startSmsVerification(env: Env, request: Request, rawPhone: string, purpose: Purpose = 'member'): Promise<Started> {
  const config = forSubmission(env, request, purpose);
  if (!config) return {status: 'unavailable'};
  const phone = destination(env, rawPhone);
  if (!phone) return {status: 'invalid'};
  const fields = new URLSearchParams({Channel: 'sms', To: phone});
  // The provider-owned bucket is shared by every owner login, including requests from different IPs.
  if (config.trialOwner) {
    const failure = await authorizeTrialOwner(env, request, config, phone, 'start');
    if (failure) return {status: failure};
  } else if (purpose === 'owner') {
    const ownerPhone = import.meta.env?.VITE_FORMAL_PREVIEW === 'true' ? env.FORMAL_PREVIEW_OWNER_PHONE : env.FORMAL_OWNER_PHONE;
    if (phone !== normalizeCollectivePhone(ownerPhone)) return {status: 'invalid'};
    if (!await ownerRateLimited(env, config)) return {status: 'unavailable'};
    fields.set('RateLimits', JSON.stringify({formal_owner: 'owner'}));
  }
  const result = await submit(config, 'Verifications', fields);
  if (result.error) return {status: result.error};
  const row = result.record;
  if (!bound(row, config, {phone}) || row.status !== 'pending' || row.valid !== false || typeof row.sid !== 'string') {
    return {status: 'unavailable'};
  }
  return {status: 'pending', sid: row.sid};
}

export async function checkSmsVerification(env: Env, request: Request, rawPhone: string, sid: string, code: string, purpose: Purpose = 'member'): Promise<'approved' | Failure> {
  const config = forSubmission(env, request, purpose);
  if (!config) return 'unavailable';
  const phone = destination(env, rawPhone);
  if (!phone || !verificationSid.test(sid) || !/^\d{4,10}$/.test(code)) return 'invalid';
  let fields;
  if (config.trialOwner) {
    if (code.length !== 6) return 'invalid';
    const failure = await authorizeTrialOwner(env, request, config, phone, 'check');
    if (failure) return failure;
    fields = new URLSearchParams({To: phone, Code: code});
  } else {
    fields = new URLSearchParams({VerificationSid: sid, Code: code});
  }
  // Even when the trial endpoint accepts only To+Code, the response must still identify the exact original VE.
  const result = await submit(config, 'VerificationCheck', fields);
  if (result.error) return result.error;
  const row = result.record;
  if (!bound(row, config, {phone, sid})) return 'invalid';
  return row.status === 'approved' && row.valid === true ? 'approved' : 'invalid';
}
