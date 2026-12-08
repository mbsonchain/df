import {useState} from 'react';
import {data, Form, Link, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/admin.onboarding';
import {getCollectiveStaffId} from '~/lib/collective-auth.server';
import {readCollectiveBody} from '~/lib/collective-json.server';
import {copyLimit, renderDecision, type Decision} from '~/lib/onboarding-copy';
import {getOnboardingCopy, saveOnboardingCopy} from '~/lib/onboarding-copy.server';
import styles from '~/styles/messaging.css?url';

const path = '/admin/onboarding';
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
};
export const headers = () => privateHeaders;
export const meta = () => [{title: 'Onboarding messages — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];
export const links = () => [{rel: 'stylesheet', href: styles}];

export async function loader({request, context}: Route.LoaderArgs) {
  try {
    if (!await getCollectiveStaffId(request, context.env)) {
      const signIn = context.env.FORMAL_IDENTITY_PROVIDER === 'twilio' ? '/owner?next=' : '/network?enter=1&next=';
      return data({error: 'Staff sign-in required.', signIn: signIn + path} as const, {status: 403, headers: privateHeaders});
    }
    return data(await getOnboardingCopy(context.env), {headers: privateHeaders});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({error: 'Onboarding messages are temporarily unavailable.', signIn: null} as const, {status: 503, headers: privateHeaders});
  }
}

type Draft = {revision: string; copy: Record<Decision, string>};
function feedback(status: number, message: string, draft?: Draft) {
  return data({status, message, draft}, {status, headers: privateHeaders});
}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) {
    return feedback(403, 'The request could not be verified.');
  }
  let draft: Draft | undefined;
  try {
    if (!await getCollectiveStaffId(request, context.env)) return feedback(403, 'Staff sign-in required.');
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return feedback(415, 'Use the onboarding message form to save changes.');
    }
    const form = new URLSearchParams(await readCollectiveBody(request, 32_768));
    if (['approved', 'declined', 'revision'].some(name => form.getAll(name).length !== 1)) {
      return feedback(400, 'Please submit both messages from the editor.');
    }
    draft = {
      revision: form.get('revision')!,
      copy: {approved: form.get('approved')!, declined: form.get('declined')!},
    };
    await saveOnboardingCopy(context.env, draft.revision, draft.copy);
    return feedback(200, 'Messages saved for future decisions.');
  } catch (error) {
    if (error instanceof Response) {
      if (error.headers.has('Location')) throw error;
      if (error.status === 413) return feedback(413, 'The messages are too long.');
      if (error.status === 400) return feedback(400, 'The form could not be read.');
      if (error.status === 409 || error.status === 422) return feedback(error.status, await error.text(), draft);
    }
    return feedback(503, 'Saving could not be confirmed. Reload the saved messages before trying again.', draft);
  }
}

function MessageField({decision, label, initial}: {decision: Decision; label: string; initial: string}) {
  const [text, setText] = useState(initial);
  return (
    <section className="ms-editor" aria-labelledby={decision + '-title'}>
      <div className="ms-fields">
        <h2 id={decision + '-title'}>{label}</h2>
        <label>
          message text
          <textarea name={decision} value={text} onChange={event => setText(event.target.value)} maxLength={copyLimit} rows={4} required />
        </label>
      </div>
      <div className="ms-composer">
        <span>SMS preview</span>
        <p className="ms-message-body">{renderDecision(decision, text)}</p>
      </div>
    </section>
  );
}

export default function OnboardingMessages() {
  const saved = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  if ('error' in saved) return (
    <section className="messaging-suite">
      <h1>onboarding messages</h1>
      <p role="status">{saved.error}</p>
      {saved.signIn && <Link className="ms-link" to={saved.signIn}>staff sign in</Link>}
    </section>
  );
  const current = result?.draft ?? saved;
  const needsReload = result?.status === 409 || result?.status === 503;
  return (
    <section className="messaging-suite" aria-labelledby="onboarding-title">
      <header className="ms-head">
        <h1 id="onboarding-title">onboarding messages</h1>
        <div className="ms-staff-tools">
          <Link to="/admin/messaging">messaging</Link>
          <Link to="/admin/collective">collective roster</Link>
        </div>
      </header>
      <p>These texts go to applicants when you approve or decline their membership. Resending an invitation uses the current approval text.</p>
      {result && <p className="ms-notice" role={result.status === 200 ? 'status' : 'alert'}>
        {result.message} {needsReload && <Link reloadDocument className="ms-link" to={path}>reload saved messages</Link>}
      </p>}
      <Form key={current.revision} method="post">
        <input type="hidden" name="revision" value={current.revision} />
        <MessageField decision="approved" label="approval invitation" initial={current.copy.approved} />
        <MessageField decision="declined" label="decline notice" initial={current.copy.declined} />
        <div className="ms-actions">
          <button type="submit" className="ms-primary" disabled={navigation.state !== 'idle' || needsReload}>save messages</button>
        </div>
      </Form>
    </section>
  );
}
