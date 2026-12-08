import {data, useLoaderData} from 'react-router';
import type {Route} from './+types/join';
import {NetworkSignup} from '~/components/NetworkSignup';
import {applicationConfig} from '~/lib/collective-apply.server';

export function meta() {return [{title: 'Join — FORMAL'}];}
export function headers() {return {'Cache-Control': 'private, no-store'};}
export function loader({request, context}: Route.LoaderArgs) {
  return data(applicationConfig(context.env, request.url), {headers: headers()});
}

export default function Join() {
  const config = useLoaderData<typeof loader>();
  return <section className="sms-policy-page">
    <h1>apply to the FORMAL collective</h1>
    <p>use your mobile number to request a decision and, if approved, a private account setup link by text.
      recurring promotional texts about FORMAL releases and events are optional.</p>
    <NetworkSignup initialConfig={config}/>
    {!config.applicationReady && <p>message frequency varies. message and data rates may apply.
      use the unsubscribe link to stop texts, or reply STOP or HELP where replies are supported.</p>}
    <p>questions? email <a href="mailto:mb@strikeout.us">mb@strikeout.us</a>.</p>
  </section>;
}
