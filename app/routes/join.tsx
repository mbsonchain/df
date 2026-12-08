import {data, useActionData, useLoaderData} from 'react-router';
import type {Route} from './+types/join';
import {NetworkSignup} from '~/components/NetworkSignup';
import {applicationConfig, applyForCollective} from '~/lib/collective-apply.server';
import {submitPublicApplication} from '~/lib/collective-roster.server';

export function meta() {return [{title: 'Join the collective — FORMAL'}];}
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
  return <article className="sms-policy-page" aria-labelledby="signup-title">
    <h1 id="signup-title">apply to the FORMAL collective</h1>
    {result?.status === 204 ? <p role="status">application received. if approved, you’ll receive a private invitation by text.</p> :
      <>{result && <p role="alert">{result.status === 422 ? 'check your phone number, country code and consent, then try again.' : 'your application could not be confirmed. please try again later.'}</p>}
      <NetworkSignup initialConfig={config}/></>}
    <p>questions? email <a href="mailto:mb@desertformal.com">mb@desertformal.com</a>.</p>
  </article>;
}
