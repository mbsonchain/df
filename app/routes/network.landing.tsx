import {data, Form, Link, redirect, useActionData, type ActionFunctionArgs} from 'react-router';

export function meta() {return [{title: 'Network login — FORMAL'}, {name: 'robots', content: 'noindex'}];}
export function headers() {return {'Cache-Control': 'private, no-store'};}

export async function action({request}: ActionFunctionArgs) {
  if (request.method !== 'POST') throw new Response(null, {status: 405, headers: {Allow: 'POST'}});
  const fields = await request.formData();
  if (fields.get('username') !== 'formal1727') return data({error: 'check your username.'}, {status: 422});
  return redirect('/network/archive', {status: 303, headers: {'Cache-Control': 'no-store'}});
}

export default function NetworkQuickEntry() {
  const result = useActionData<typeof action>();
  return <section className="network-quick-entry" aria-labelledby="archive-login-title">
    <Form method="post">
      <h1 id="archive-login-title">FORMAL network</h1>
      <label>username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={128}/></label>
      {result?.error && <p role="alert">{result.error}</p>}
      <div className="archive-login-actions">
        <Link to="/network">back</Link>
        <button type="submit">enter archive</button>
      </div>
    </Form>
  </section>;
}
