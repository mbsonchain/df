import {data, Form, Link, useActionData, useLoaderData, useNavigation} from 'react-router';
import type {Route} from './+types/admin.collective';
import {ownerAuthConfigured} from '~/lib/owner-auth.server';
import {getCollectiveStaffId} from '~/lib/collective-auth.server';
import {listApplications, memberStatuses, reviewApplication, ReviewConflict} from '~/lib/collective-roster.server';
import type {MemberStatus, ReviewAction} from '~/lib/collective-roster.server';
import styles from '~/styles/collective-review.css?url';

const privateHeaders = {'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow'};
export const headers = () => privateHeaders;
export const meta = () => [{title: 'Collective review — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];
export const links = () => [{rel: 'stylesheet', href: styles}];

export async function loader({request, context}: Route.LoaderArgs) {
  const ownerAvailable = ownerAuthConfigured(context.env, request.url);
  try {
    const staffId = await getCollectiveStaffId(request, context.env);
    if (!staffId) return data({error: 'Staff sign-in required.', ownerAvailable} as const, {status: 403, headers: privateHeaders});
    const params = new URL(request.url).searchParams;
    const status = memberStatuses.find(value => value === params.get('status')) ?? 'pending';
    const after = params.get('after');
    if (after && after.length > 2048) return data({error: 'Invalid application page.', ownerAvailable} as const, {status: 400, headers: privateHeaders});
    const {rows, next} = await listApplications(context.env, status, after);
    return data({rows, next, after, status, statuses: memberStatuses, nativeOwner: staffId === 'native-owner'}, {headers: privateHeaders});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return data({error: 'Collective review is temporarily unavailable.', ownerAvailable} as const, {status: 503, headers: privateHeaders});
  }
}

const actions: ReviewAction[] = ['approve', 'hold', 'decline', 'resend', 'revoke', 'retry-notice'];
export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin) return data({message: 'The request could not be verified.'}, {status: 403, headers: privateHeaders});
  try {
    const staffId = await getCollectiveStaffId(request, context.env);
    if (!staffId) return data({message: 'Staff sign-in required.'}, {status: 403, headers: privateHeaders});
    const form = await request.formData();
    const intent = actions.find(item => item === form.get('intent'));
    const revision = form.get('revision');
    if (!intent || typeof revision !== 'string' || !/^\d+$/.test(revision)) return data({message: 'Unknown review action.'}, {status: 400, headers: privateHeaders});
    const message = await reviewApplication(context.env, {staffId, action: intent, id: String(form.get('id')), revision: Number(revision)});
    return data({message}, {headers: privateHeaders});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    if (error instanceof ReviewConflict) return data({message: error.message}, {status: 409, headers: privateHeaders});
    return data({message: 'Could not confirm the action. Refresh to see the current status.'}, {status: 503, headers: privateHeaders});
  }
}

function reviewUrl(status: MemberStatus, after?: string) {
  const params = new URLSearchParams({status});
  if (after) params.set('after', after);
  return `?${params}`;
}

const reviewOptions: Record<MemberStatus, ReviewAction[]> = {
  pending: ['approve', 'hold', 'decline'], invited: ['resend', 'revoke'], active: ['revoke'], declined: [], revoked: [],
};

export default function CollectiveReview() {
  const roster = useLoaderData<typeof loader>();
  const feedback = useActionData<typeof action>();
  const navigation = useNavigation();
  if ('error' in roster) return <section className="collective-review"><h1>collective review</h1><p role="status">{roster.error}</p><a href={roster.ownerAvailable ? '/owner?next=/admin/collective' : '/network?enter=1&next=/admin/collective'}>sign in</a></section>;

  return <section className="collective-review" aria-labelledby="review-title">
    <h1 id="review-title">collective review</h1>
    <Link to="/admin/messaging">messaging</Link> · <Link to="/admin/onboarding">onboarding messages</Link>{roster.nativeOwner && <> · <Link to="/owner">owner account</Link></>}
    <nav aria-label="Application status" className="review-tabs">{roster.statuses.map(status => <Link key={status} aria-current={status === roster.status ? 'page' : undefined} to={reviewUrl(status)}>{status}</Link>)}</nav>
    {feedback && <p role="status">{feedback.message}</p>}
    {roster.rows.length === 0 ? <p>No {roster.status} applications on this page.</p> : <ul className="review-list">{roster.rows.map(row => {
      const retryNotice = row.notice_delivery && ['not-configured','pending','unknown','dispatching','failed'].includes(row.notice_delivery) && (row.status === 'declined' || row.status === 'invited');
      const options = retryNotice ? [...reviewOptions[row.status], 'retry-notice' as const] : reviewOptions[row.status];
      return <li key={row.id}>
        <div className="review-applicant"><strong>{row.phone}</strong><time dateTime={row.created_at}>applied {row.created_at.slice(0, 10)}</time>
          {row.status === 'pending' && row.reviewed_at && <span>held for review</span>}
          {row.status === 'invited' && row.invite_expires_at && <time dateTime={row.invite_expires_at}>invite expires {row.invite_expires_at.slice(0, 10)}</time>}
          {row.notice_delivery && <span>{row.notice_delivery === 'not-configured' ? 'SMS setup needed' : `SMS: ${row.notice_delivery}`}</span>}
        </div>
        {options.length > 0 && <Form method="post" className="review-actions">
          <input type="hidden" name="id" value={row.id}/><input type="hidden" name="revision" value={row.revision}/>
          {options.map(intent => <button key={intent} type="submit" name="intent" value={intent} disabled={navigation.state !== 'idle'}>{intent === 'retry-notice' ? 'check / retry notice' : intent}</button>)}
        </Form>}
      </li>;
    })}</ul>}
    <nav aria-label="Application pages" className="review-pagination">{roster.after && <Link to={reviewUrl(roster.status)}>first page</Link>}{roster.next && <Link to={reviewUrl(roster.status, roster.next)}>next</Link>}</nav>
  </section>;
}
