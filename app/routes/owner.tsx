import {data, Form, Link, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/owner';
import {handleOwnerAction, ownerHeaders, ownerPage} from '~/lib/owner-auth.server';

export const headers = () => ownerHeaders;
export const meta = () => [{title: 'Owner sign-in — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];

export async function loader({request, context}: Route.LoaderArgs) {
  return data(await ownerPage(request, context.env), {headers: ownerHeaders});
}

export async function action({request, context}: Route.ActionArgs) {
  const response = await handleOwnerAction(request, context.env);
  if (response.headers.has('Location')) return response;
  return data(await response.json() as {message: string}, {status: response.status, headers: ownerHeaders});
}

export default function Owner() {
  const {state, next} = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  return <section className="sms-policy-page owner-access" aria-labelledby="owner-title">
    <h1 id="owner-title">{state === 'session' ? 'owner account' : 'owner sign-in'}</h1>
    {state === 'unconfigured' ? <p>owner sign-in is not configured on this site.</p> :
      state === 'session' ? <>
        <nav aria-label="Owner tools"><Link to="/admin/messaging">messaging</Link><Link to="/admin/collective">collective</Link><Link to="/network/archive">archive</Link></nav>
        <Form method="post"><button name="intent" value="logout">sign out</button></Form>
      </> : state === 'challenge' ? <>
        <Form method="post" className="collective-application-form">
          <label>code sent to your phone<input type="text" name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{4,10}" maxLength={10} required/></label>
          <button type="submit" name="intent" value="check" disabled={busy}>verify and enter</button>
        </Form>
        <Form method="post"><button name="intent" value="logout" disabled={busy}>start over</button></Form>
      </> : <Form method="post" className="collective-application-form">
        <label>username<input name="username" type="text" autoComplete="username" required/></label>
        <label>password<input name="password" type="password" autoComplete="current-password" required/></label>
        <input type="hidden" name="next" value={next}/>
        <button type="submit" name="intent" value="start" disabled={busy}>{busy ? 'signing in…' : 'text me a code'}</button>
      </Form>}
    {result && <p role="alert">{result.message}</p>}
  </section>;
}
