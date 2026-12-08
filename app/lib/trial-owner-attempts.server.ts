import {matchesCollectiveOrigin} from './collective-origin';
import {shopifyRosterConfigured} from './collective-shopify-config';
import {readField, writeFields} from './collective-shopify.server';

declare global {
  interface Env {
    FORMAL_PREVIEW_VERIFY_TRIAL?: string;
  }
}

type Action = 'start' | 'check';
type Result = 'ok' | 'limited' | 'unavailable';
const tenMinutes = 600_000;
const day = 86_400_000;

export function isPrivateTrialOwnerPreview(env: Env, requestUrl: string) {
  if (
    import.meta.env?.DEV || import.meta.env?.VITE_FORMAL_PREVIEW !== 'true' ||
    env.FORMAL_PREVIEW_VERIFY_TRIAL !== 'true' || !shopifyRosterConfigured(env) ||
    !matchesCollectiveOrigin(requestUrl, env.FORMAL_VERIFY_PREVIEW_ORIGIN) ||
    !matchesCollectiveOrigin(requestUrl, env.FORMAL_SITE_ORIGIN)
  ) return false;
  const url = new URL(requestUrl);
  return !url.port && (url.hostname.endsWith('.myshopify.dev') || url.hostname.endsWith('.hydrogen.shop'));
}

// Count a reservation before contacting Twilio. A definite failure or timeout
// still consumes the attempt. All isolates and visitors share the same record.
export async function reserveTrialOwnerAttempt(env: Env, request: Request, action: Action): Promise<Result> {
  if (!isPrivateTrialOwnerPreview(env, request.url) || request.method !== 'POST' ||
    request.headers.get('Origin') !== new URL(request.url).origin || (action !== 'start' && action !== 'check')) return 'unavailable';

  const isStart = action === 'start';
  const keepFor = isStart ? day : tenMinutes;
  const maxRetained = isStart ? 8 : 5;
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const field = await readField<unknown>(env, 'trial_owner_attempts', action);
      if (field.namespace !== 'formal_preview_trial_owner_attempts') return 'unavailable';
      const previous = field.digest === null && field.value === null ? [] : field.value;
      if (!Array.isArray(previous) || previous.length > maxRetained ||
        !previous.every((time): time is number => typeof time === 'number' && Number.isSafeInteger(time) && time >= 0)) return 'unavailable';
      const now = Date.now();
      const retained = previous.filter(time => time > now - keepFor);
      if (retained.length >= maxRetained ||
        (isStart && retained.filter(time => time > now - tenMinutes).length >= 3)) return 'limited';
      if (await writeFields(env, [{...field, value: [...retained, now]}])) return 'ok';
    }
    return 'unavailable';
  } catch {
    return 'unavailable';
  }
}
