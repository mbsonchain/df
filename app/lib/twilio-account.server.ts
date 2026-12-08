type AccountStatus = 'full' | 'trial' | 'inactive' | 'unconfigured' | 'unverified';
type ServiceStatus = 'verified' | 'missing' | 'wrong-webhook' | 'unverified';

const activeAccounts = new WeakMap<Env, {sid: string; token: string; until: number}>();

// Only the fields checked below may leave these functions. An Account response can include an auth token.
async function twilioGet(env: Env, url: string) {
  const response = await fetch(url, {
    method: 'GET', redirect: 'error', signal: AbortSignal.timeout(6000),
    headers: {Authorization: 'Basic ' + btoa(env.TWILIO_ACCOUNT_SID + ':' + env.TWILIO_AUTH_TOKEN)},
  });
  return response.ok ? await response.json() as Record<string, unknown> : null;
}

export async function getTwilioAccountStatus(env: Env, refresh = false): Promise<AccountStatus> {
  const sid = env.TWILIO_ACCOUNT_SID;
  const token = env.TWILIO_AUTH_TOKEN;
  if (!sid || !/^AC[0-9a-f]{32}$/i.test(sid) || !token) return 'unconfigured';
  const cached = activeAccounts.get(env);
  if (!refresh && cached?.sid === sid && cached.token === token && cached.until > Date.now()) return 'full';
  activeAccounts.delete(env);
  try {
    const account = await twilioGet(env, 'https://api.twilio.com/2010-04-01/Accounts/' + sid + '.json');
    if (!account || account.sid !== sid) return 'unverified';
    if (account.status !== 'active') return 'inactive';
    if (account.type === 'Trial') return 'trial';
    if (account.type !== 'Full') return 'unverified';
    activeAccounts.set(env, {sid, token, until: Date.now() + 60_000});
    return 'full';
  } catch {
    return 'unverified';
  }
}

export async function checkTwilioService(env: Env, sid: string | undefined, callback: string | null): Promise<ServiceStatus> {
  if (!sid) return 'missing';
  if (!/^MG[0-9a-f]{32}$/i.test(sid)) return 'unverified';
  try {
    const service = await twilioGet(env, 'https://messaging.twilio.com/v1/Services/' + sid);
    if (!service || service.sid !== sid || service.account_sid !== env.TWILIO_ACCOUNT_SID) return 'unverified';
    return callback && service.inbound_request_url === callback && service.inbound_method === 'POST'
      && service.use_inbound_webhook_on_number === false ? 'verified' : 'wrong-webhook';
  } catch {
    return 'unverified';
  }
}
