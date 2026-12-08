import {data, Form, Link, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/admin.messaging-connection';
import {getCollectiveStaffId} from '~/lib/collective-auth.server';
import {getTwilioAccountStatus, checkTwilioService} from '~/lib/twilio-account.server';
import {twilioConfiguration, twilioInboundPath} from '~/lib/twilio.server';
import styles from '~/styles/collective-review.css?url';

const privateHeaders = {'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow'};
export const headers = () => privateHeaders;
export const links = () => [{rel: 'stylesheet', href: styles}];
export const meta = () => [{title: 'Messaging connection — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];

async function staffAccess(request: Request, env: Env) {
  try {
    return (await getCollectiveStaffId(request, env)) ? 200 : 403;
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return 503;
  }
}

function inboundAddress(env: Env) {
  if (!env.FORMAL_SITE_ORIGIN) return null;
  try {
    const url = new URL(env.FORMAL_SITE_ORIGIN);
    return url.protocol === 'https:' && url.href === url.origin + '/' ? url.origin + twilioInboundPath : null;
  } catch {
    return null;
  }
}

function diagnosticEnvironment(env: Env): Env {
  if (import.meta.env?.VITE_FORMAL_PREVIEW !== 'true' && !import.meta.env?.DEV) return env;
  return {...env,
    TWILIO_ACCOUNT_SID: env.TWILIO_PREVIEW_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: env.TWILIO_PREVIEW_AUTH_TOKEN,
    TWILIO_MESSAGING_SERVICE_SID: undefined,
    TWILIO_RCS_MESSAGING_SERVICE_SID: undefined,
  };
}

export async function loader({request, context}: Route.LoaderArgs) {
  const status = await staffAccess(request, context.env);
  const native = context.env.FORMAL_IDENTITY_PROVIDER === 'twilio';
  if (status !== 200) return data({allowed: false, native} as const, {status, headers: privateHeaders});
  const env = diagnosticEnvironment(context.env);
  return data({
    allowed: true, native, accountConfigured: Boolean(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN),
    callback: inboundAddress(env), channels: twilioConfiguration(env),
  } as const, {headers: privateHeaders});
}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) {
    return data(null, {status: 403, headers: privateHeaders});
  }
  const status = await staffAccess(request, context.env);
  if (status !== 200) return data(null, {status, headers: privateHeaders});
  const env = diagnosticEnvironment(context.env);
  const account = await getTwilioAccountStatus(env, true);
  const canCheckServices = account === 'full' || account === 'trial';
  const callback = inboundAddress(env);
  const [sms, rcs] = canCheckServices ? await Promise.all([
    checkTwilioService(env, env.TWILIO_MESSAGING_SERVICE_SID, callback),
    checkTwilioService(env, env.TWILIO_RCS_MESSAGING_SERVICE_SID, callback),
  ]) : [null, null];
  return data({account, sms, rcs}, {headers: privateHeaders});
}

const accountLabels = {
  full: 'Connected · paid account', trial: 'Connected · free trial', inactive: 'Account inactive',
  unconfigured: 'Account SID and auth token needed', unverified: 'Could not verify the account with Twilio',
};
const serviceLabels = {
  verified: 'Connected · inbound webhook verified', missing: 'No service configured',
  'wrong-webhook': 'Connected · update the inbound webhook in Twilio', unverified: 'Could not verify the Messaging Service',
};

export default function MessagingConnection() {
  const setup = useLoaderData<typeof loader>();
  const check = useActionData<typeof action>();
  const navigation = useNavigation();
  if (!setup.allowed) return <section className="collective-review"><h1>messaging connection</h1>
    <p>Staff sign-in required.</p><Link to={setup.native ? "/owner" : "/network?enter=1&next=/admin/messaging-connection"}>sign in</Link></section>;
  return <section className="collective-review"><nav className="review-pagination"><Link to="/admin/messaging">messaging</Link>{setup.native && <Link to="/owner">owner account</Link>}</nav>
    <h1>connection</h1>
    <dl className="connection-results">
      <div><dt>Twilio account</dt><dd>{check ? accountLabels[check.account] : setup.accountConfigured ? 'Ready to check' : 'Account SID and auth token needed'}</dd></div>
      {check?.sms && <div><dt>SMS service</dt><dd>{serviceLabels[check.sms]}</dd></div>}
      {check?.rcs && <div><dt>RCS service</dt><dd>{serviceLabels[check.rcs]}</dd></div>}
      <div><dt>Live sending</dt><dd>{check?.account === 'trial' ? 'Paused on the trial' : setup.channels.sms ? 'Enabled · paid account required' : 'Paused'}</dd></div>
      {setup.callback && <div><dt>Inbound webhook (POST)</dt><dd><code>{setup.callback}</code></dd></div>}
    </dl>
    <Form method="post" className="review-actions"><button disabled={navigation.state !== 'idle'}>{navigation.state === 'idle' ? 'check connection' : 'checking…'}</button></Form>
  </section>;
}
