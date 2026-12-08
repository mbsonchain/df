import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const verify = 'https://verify.twilio.com';
const caps = [{interval: 600, max: 3}, {interval: 86400, max: 8}];
const sidOf = prefix => value => typeof value === 'string' && new RegExp('^' + prefix + '[0-9a-fA-F]{32}$').test(value);

class ProviderError extends Error {
  constructor(status, code) {
    super(status ? `Twilio returned HTTP ${status}${code ? ' (code ' + code + ')' : ''}.` : 'Twilio did not confirm the request.');
    this.reconcile = !status || status >= 500 || status === 408 || status === 409 || [60208, 60211].includes(code);
  }
}

export async function setupVerify(env, {preview = false, dryRun = false, request = fetch} = {}) {
  if (preview && env.FORMAL_PREVIEW_VERIFY_TRIAL === 'true') {
    throw Error('Use the shared trial Verify service SID shown in Twilio Console for this preview. Custom service setup requires an upgraded account.');
  }
  const prefix = preview ? 'TWILIO_PREVIEW_' : 'TWILIO_';
  const account = env[prefix + 'ACCOUNT_SID'];
  const token = env[prefix + 'AUTH_TOKEN'];
  const specified = env[prefix + 'VERIFY_SERVICE_SID'];
  const key = !preview && env.TWILIO_API_KEY_SID;
  const secret = !preview && env.TWILIO_API_KEY_SECRET;
  if (!sidOf('AC')(account) || (!key && !token) || (key || secret) && (!sidOf('SK')(key) || !secret)) {
    throw Error('Set the account SID and a complete set of credentials for this environment.');
  }
  if (specified && !sidOf('VA')(specified)) throw Error('The configured Verify service SID is invalid.');
  if (preview && (account.toLowerCase() === env.TWILIO_ACCOUNT_SID?.toLowerCase() ||
      token === env.TWILIO_AUTH_TOKEN || specified && specified.toLowerCase() === env.TWILIO_VERIFY_SERVICE_SID?.toLowerCase())) {
    throw Error('Preview requires a separate Twilio account and Verify service.');
  }
  const auth = 'Basic ' + Buffer.from((key || account) + ':' + (secret || token)).toString('base64');
  const plan = [];
  async function api(url, fields) {
    let response;
    try {
      response = await request(url, {method: fields ? 'POST' : 'GET', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: {Authorization: auth}, body: fields ? new URLSearchParams(fields) : undefined});
    } catch {throw new ProviderError(0);}
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ProviderError(response.status, Number.isInteger(data?.code) ? data.code : undefined);
    if (!data || typeof data !== 'object') throw new ProviderError(0);
    return data;
  }
  async function list(path, collection) {
    const rows = [];
    const seen = new Set();
    let page = new URL(path + '?PageSize=1000', verify);
    while (page) {
      if (page.origin !== verify || page.username || page.password || page.pathname !== path || seen.has(page.href)) {
        throw Error('Twilio returned an invalid pagination link.');
      }
      seen.add(page.href);
      const data = await api(page.href);
      if (!Array.isArray(data[collection]) || data[collection].some(item => item?.account_sid !== account)) {
        throw Error('Twilio returned data outside the expected account or collection.');
      }
      rows.push(...data[collection]);
      page = data.meta?.next_page_url ? new URL(data.meta.next_page_url, verify) : null;
    }
    return rows;
  }
  // Recover a concurrent create or an ambiguous write by reading current provider state.
  // Never resend an unconfirmed POST. A later invocation begins from a fresh read.
  async function reconcile(description, path, fields, find, valid = Boolean) {
    plan.push(description);
    if (dryRun) return null;
    let cause;
    try {await api(verify + path, fields);}
    catch (error) {
      if (!(error instanceof ProviderError) || !error.reconcile) throw error;
      cause = error;
    }
    for (const wait of [0, 150, 500]) {
      if (wait) await delay(wait);
      const current = await find();
      if (valid(current)) return current;
    }
    throw cause || Error('Twilio has not confirmed the change. Rerun setup to reconcile it.');
  }
  // An API key might belong to another account. Check its identity before creating the first service.
  if (key) {
    const identity = await api('https://api.twilio.com/2010-04-01/Accounts/' + account + '.json');
    if (identity.sid !== account || identity.status !== 'active') throw Error('The API key could not verify the selected active account.');
  }
  const services = '/v2/Services';
  // Verify Service creation exposes FriendlyName, which does not guarantee uniqueness across hosts.
  // Re-read after create, and require an explicit VA if simultaneous first-time setups produced duplicates.
  async function findService() {
    const matches = (await list(services, 'services')).filter(s => s.friendly_name === 'FORMAL');
    if (matches.length > 1) throw Error('Multiple FORMAL Verify services exist. Set the intended Verify service SID and rerun.');
    return matches[0];
  }
  let service = specified ? await api(verify + services + '/' + specified) : await findService();
  if (!service) service = await reconcile('Create the FORMAL Verify service', services, {FriendlyName: 'FORMAL'}, findService);
  const needLimit = 'Create the formal_owner rate limit';
  const needBucket = c => `Set the owner limit to ${c.max} per ${c.interval} seconds`;
  if (!service) return {serviceSid: null, plan: [...plan, needLimit, ...caps.map(needBucket)]};
  if (!sidOf('VA')(service.sid) || service.account_sid !== account || specified && service.sid !== specified) {
    throw Error('The Verify service did not match the selected account and SID.');
  }
  const limits = services + '/' + service.sid + '/RateLimits';
  const findLimit = async () => (await list(limits, 'rate_limits')).find(l => l.unique_name === 'formal_owner' && l.service_sid === service.sid);
  let limit = await findLimit();
  if (!limit) limit = await reconcile(needLimit, limits, {UniqueName:'formal_owner'}, findLimit);
  if (!limit) return {serviceSid: service.sid, plan: [...plan, ...caps.map(needBucket)]};
  if (!sidOf('RK')(limit.sid)) throw Error('Twilio returned an invalid rate limit SID.');
  const buckets = limits + '/' + limit.sid + '/Buckets';
  const readBuckets = async () => (await list(buckets, 'buckets')).filter(b => b.service_sid === service.sid && b.rate_limit_sid === limit.sid);
  for (const cap of caps) {
    const secure = rows => rows.some(b => Number.isInteger(b.max) && b.max >= 1 && b.max <= cap.max && Number.isInteger(b.interval) && b.interval >= cap.interval);
    const rows = await readBuckets();
    if (secure(rows)) continue;
    const existing = rows.find(b => b.interval === cap.interval);
    if (existing && !sidOf('BL')(existing.sid)) throw Error('Twilio returned an invalid bucket SID.');
    const path = existing ? buckets + '/' + existing.sid : buckets;
    const fields = existing ? {Max: String(cap.max)} : {Max:String(cap.max), Interval:String(cap.interval)};
    await reconcile(needBucket(cap), path, fields, readBuckets, secure);
  }
  return {serviceSid: service.sid, plan};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const args = process.argv.slice(2);
    if (args.some(arg => !['--preview', '--dry-run'].includes(arg))) throw Error('Usage: node scripts/setup-twilio-verify.mjs [--preview] [--dry-run]');
    const preview = args.includes('--preview');
    const dryRun = args.includes('--dry-run');
    const {serviceSid, plan} = await setupVerify(process.env, {preview, dryRun});
    for (const step of plan) console.log((dryRun ? 'Would apply: ' : 'Applied: ') + step);
    if (!plan.length) console.log('The owner rate limit is already configured.');
    if (serviceSid) console.log((preview ? 'TWILIO_PREVIEW_VERIFY_SERVICE_SID=' : 'TWILIO_VERIFY_SERVICE_SID=') + serviceSid);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
