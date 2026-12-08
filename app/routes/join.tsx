import {data, useActionData, useLoaderData} from 'react-router';
import type {Route} from './+types/join';
import {ApplicationReceipt, NetworkSignup} from '~/components/NetworkSignup';
import applicationStyles from '~/styles/collective-application.css?url';
import {applicationConfig, applyForCollective} from '~/lib/collective-apply.server';
import {submitPublicApplication} from '~/lib/collective-roster.server';

export function meta() {return [{title: 'Join the collective — FORMAL'}];}
export function links() {return [{rel: 'stylesheet', href: applicationStyles}];}
export function headers() {return {'Cache-Control': 'private, no-store'};}
export function loader({context, request}: Route.LoaderArgs) {
  return data(applicationConfig(context.env, request.url), {headers: headers()});
}

export async function action({request, context}: Route.ActionArgs) {
  const result = await applyForCollective(request, context.env, submitPublicApplication);
  return data({status: result.status}, {status: result.status === 204 ? 200 : result.status, headers: headers()});
}

export default function Join() {
  const config = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const error = result?.status === 422 ? 'check your mobile number and application text consent, then try again.'
    : result?.status === 429 ? 'too many attempts. try again later.' : 'your application could not be confirmed. please try again later.';
  return <article className="sms-policy-page collective-application-page" aria-labelledby="signup-title">
    <h1 id="signup-title">apply to the FORMAL collective</h1>
    {result?.status === 204 ? <ApplicationReceipt/> :
      <>{result && <p role="alert">{error}</p>}
      <NetworkSignup initialConfig={config}/></>}
    <p className="application-contact">questions? <a href="mailto:mb@desertformal.com">mb@desertformal.com</a></p>
  </article>;
}
