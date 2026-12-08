import {useEffect, useRef, useState} from 'react';
import {
  data,
  Form,
  Link,
  redirect,
  useActionData,
  useFetcher,
  useLoaderData,
  useNavigation,
  type ShouldRevalidateFunctionArgs,
} from 'react-router';
import type {Route} from './+types/admin.messaging';
import {CollectiveAccountSettings, CollectiveSignOut} from '~/components/CollectiveLogin';
import {ownerAuthConfigured} from '~/lib/owner-auth.server';
import {getCollectiveStaffId} from '~/lib/collective-auth.server';
import {
  createCampaign,
  getCampaign,
  listCampaigns,
  listCampaignDeliveries,
  listDirectDeliveries,
  listInbox,
  MessagingError,
  previewAudience,
  replyToInbound,
  sendCampaignBatch,
  updateCampaign,
} from '~/lib/messaging-store.server';
import type {Campaign, Delivery} from '~/lib/messaging-store.server';
import {twilioConfiguration} from '~/lib/twilio.server';
import {
  audienceLabels,
  campaignBody,
  campaignTextLimit,
  channelLabels,
  editableBody,
  optOutLine,
  senderPrefix,
} from '~/lib/messaging-composer';
import styles from '~/styles/messaging.css?url';

const path = '/admin/messaging';
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};
export const headers = () => privateHeaders;
export function shouldRevalidate({actionResult, defaultShouldRevalidate}: ShouldRevalidateFunctionArgs) {
  return actionResult?.kind === 'count' ? false : defaultShouldRevalidate;
}
export const meta = () => [{title: 'Messaging — FORMAL'}, {name: 'robots', content: 'noindex, nofollow'}];
export const links = () => [{rel: 'stylesheet', href: styles}];

function destination(view: string, id?: string, after?: string | null) {
  const search = new URLSearchParams({view});
  if (id) search.set('id', id);
  if (after) search.set('after', after);
  return `${path}?${search}`;
}

function parseRevision(value: FormDataEntryValue | null) {
  if (typeof value !== 'string' || !/^\d{1,15}$/.test(value)) return null;
  return Number(value);
}

function validId(id: string) {
  return /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id);
}

function validAudience(value: string): value is keyof typeof audienceLabels {
  return Object.prototype.hasOwnProperty.call(audienceLabels, value);
}

const loadError = (error: string, status: number, ownerPortal = false) =>
  data({view: 'error' as const, error, status, ownerPortal}, {status, headers: privateHeaders});
const actionError = (error: string, status: number) =>
  data({kind: 'error' as const, error}, {status, headers: privateHeaders});

export async function loader({request, context}: Route.LoaderArgs) {
  try {
    const env = context.env;
    const staffId = await getCollectiveStaffId(request, env);
    if (!staffId) return loadError('Staff sign-in required.', 403, ownerAuthConfigured(env, request.url));
    const params = new URL(request.url).searchParams;
    const view = params.get('view') ?? 'campaigns';
    const after = params.get('after');
    if (after && after.length > 2048) return loadError('Invalid page.', 400);
    const ready = {...twilioConfiguration(env), ownerPortal: staffId === 'native-owner'};
    if (view === 'activity')
      return data(
        {view: 'activity' as const, page: await listDirectDeliveries(env, after), ready},
        {headers: privateHeaders},
      );
    if (view === 'inbox') {
      const page = await listInbox(env, after);
      const rows = page.rows.map((item) => ({...item, requestId: crypto.randomUUID()}));
      return data({view: 'inbox' as const, page: {...page, rows}, ready}, {headers: privateHeaders});
    }
    if (view === 'new') return data({view: 'new' as const, id: crypto.randomUUID(), ready}, {headers: privateHeaders});
    if (view === 'campaigns')
      return data({view: 'campaigns' as const, page: await listCampaigns(env, after), ready}, {headers: privateHeaders});
    const id = params.get('id');
    if (!['edit', 'campaign'].includes(view) || !id || !validId(id)) return loadError('Campaign not found.', 404);
    const campaign = await getCampaign(env, id);
    if (!campaign) return loadError('Campaign not found.', 404);
    if (view === 'edit' && campaign.state === 'draft')
      return data({view: 'edit' as const, campaign, ready}, {headers: privateHeaders});
    const [page, audience] = await Promise.all([
      listCampaignDeliveries(env, id, after),
      campaign.state === 'draft' ? previewAudience(env, campaign.audience) : null,
    ]);
    return data({view: 'campaign' as const, campaign, page, audience, ready}, {headers: privateHeaders});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return loadError('Messaging is temporarily unavailable.', 503);
  }
}

export async function action({request, context}: Route.ActionArgs) {
  if (request.method !== 'POST' || request.headers.get('Origin') !== new URL(request.url).origin)
    return actionError('The request could not be verified.', 403);
  try {
    const env = context.env;
    const staffId = await getCollectiveStaffId(request, env);
    if (!staffId) return actionError('Staff sign-in required.', 403);
    const form = await request.formData();
    const value = (name: string) => (typeof form.get(name) === 'string' ? String(form.get(name)) : '');
    const intent = value('intent');
    if (intent === 'reply') {
      const message = value('text').trim();
      if (!message || message.length > 1600 - senderPrefix.length)
        return actionError('Enter a reply within the character limit.', 400);
      const receipt = await replyToInbound(env, {
        sid: value('sid'),
        requestId: value('requestId'),
        body: senderPrefix + message,
        staffId,
      });
      return data(
        {kind: 'reply' as const, status: receipt.status, requestId: value('requestId'), nextRequestId: crypto.randomUUID()},
        {headers: privateHeaders},
      );
    }
    const id = value('id');
    if (!validId(id)) return actionError('Invalid campaign.', 400);
    const revision = parseRevision(form.get('revision'));
    if (intent === 'create' || intent === 'update') {
      const title = value('title').trim();
      const text = value('text').trim();
      const audience = value('audience');
      const channel = value('channel');
      if (
        !title ||
        title.length > 100 ||
        !text ||
        text.length > campaignTextLimit ||
        !validAudience(audience) ||
        (channel !== 'sms' && channel !== 'rcs')
      ) {
        return actionError('Enter a campaign name, message, audience and channel within the limits shown.', 400);
      }
      const draft = {id, title, body: campaignBody(text), audience, channel, staffId} as const;
      if (intent === 'create') await createCampaign(env, draft);
      else if (revision !== null) await updateCampaign(env, {...draft, revision});
      else return actionError('Reopen the draft to edit its current version.', 409);
      return redirect(destination('campaign', id), {status: 303, headers: privateHeaders});
    }
    const campaign = await getCampaign(env, id);
    if (!campaign) return actionError('Campaign not found.', 404);
    if (revision !== campaign.revision) return actionError('The campaign changed. Review the current version.', 409);
    if (intent === 'count') {
      const cursor = value('after');
      if (!cursor || cursor.length > 2048 || campaign.state !== 'draft')
        return actionError('Reopen the campaign to count its current audience.', 400);
      const result = await previewAudience(env, campaign.audience, cursor);
      return data({kind: 'count' as const, cursor, ...result}, {headers: privateHeaders});
    }
    if (intent !== 'send' || value('confirm') !== 'yes')
      return actionError('Confirm the send from the campaign preview.', 400);
    if (!twilioConfiguration(env)[campaign.channel]) return actionError('Connect the selected sender before sending.', 409);
    const result = await sendCampaignBatch(env, id, revision);
    return data({kind: 'batch' as const, ...result, acknowledgement: crypto.randomUUID()}, {headers: privateHeaders});
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    if (error instanceof MessagingError) return actionError(error.message, error.status);
    return actionError('Could not confirm the action. Refresh to see the saved status.', 503);
  }
}

function Stamp({value}: {value: string}) {
  return (
    <time dateTime={value}>
      {value.slice(0, 10)} · {value.slice(11, 16)} UTC
    </time>
  );
}

function More({view, id, next}: {view: string; id?: string; next: string | null}) {
  return next ? (
    <Link className="ms-link ms-more" to={destination(view, id, next)}>
      next page
    </Link>
  ) : null;
}

function CampaignEditor({id, campaign}: {id: string; campaign?: Campaign}) {
  const [text, setText] = useState(campaign ? editableBody(campaign.body) : '');
  const {state} = useNavigation();
  return (
    <>
      <h2>{campaign ? 'edit campaign' : 'new campaign'}</h2>
      <Form method="post" className="ms-editor">
        <input type="hidden" name="intent" value={campaign ? 'update' : 'create'} />
        <input type="hidden" name="id" value={id} />
        {campaign && <input type="hidden" name="revision" value={campaign.revision} />}
        <div className="ms-fields">
          <label>
            campaign name
            <input name="title" autoComplete="off" defaultValue={campaign?.title} maxLength={100} required />
          </label>
          <label>
            audience
            <select name="audience" defaultValue={campaign?.audience ?? 'active'}>
              {Object.entries(audienceLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
            <small>Only people who opted in to announcements receive campaigns.</small>
          </label>
          <label>
            channel
            <select name="channel" defaultValue={campaign?.channel ?? 'sms'}>
              {Object.entries(channelLabels).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ms-composer">
          <label htmlFor="campaign-message">message</label>
          <div className="ms-message-input">
            <span>{senderPrefix.trim()}</span>
            <textarea
              id="campaign-message"
              name="text"
              value={text}
              onChange={(event) => setText(event.target.value)}
              maxLength={campaignTextLimit}
              rows={6}
              required
            />
            <span>{optOutLine.trim()}</span>
          </div>
          <small>
            {text.length} / {campaignTextLimit} characters
          </small>
          <div className="ms-actions">
            <button className="ms-primary" disabled={state !== 'idle'}>
              save and review
            </button>
            <Link className="ms-link" to={campaign ? destination('campaign', id) : path}>
              cancel
            </Link>
          </div>
        </div>
      </Form>
    </>
  );
}

type CountPage = {count: number; next: string | null};

function CampaignPreview({campaign, first, ready}: {campaign: Campaign; first: CountPage | null; ready: boolean}) {
  const fetcher = useFetcher<typeof action>();
  const [audience, setAudience] = useState(first);
  const lastCursor = useRef<string | null>(null);
  const cursor = audience?.next;
  useEffect(() => {
    const response = fetcher.data;
    if (response?.kind !== 'count') return;
    setAudience((previous) =>
      previous?.next === response.cursor ? {count: previous.count + response.count, next: response.next} : previous,
    );
  }, [fetcher.data]);
  useEffect(() => {
    if (campaign.state !== 'draft' || !cursor || lastCursor.current === cursor || fetcher.state !== 'idle') return;
    lastCursor.current = cursor;
    fetcher.submit({intent: 'count', id: campaign.id, revision: String(campaign.revision), after: cursor}, {method: 'post'});
  }, [campaign.id, campaign.revision, campaign.state, cursor, fetcher]);
  const hasRecipients = campaign.state !== 'draft' || (!!audience && !cursor && audience.count > 0);
  return (
    <div className="ms-preview">
      <div className="ms-details">
        <dl>
          <dt>audience</dt>
          <dd>{audienceLabels[campaign.audience]}</dd>
          <dt>channel</dt>
          <dd>{channelLabels[campaign.channel]}</dd>
          <dt>status</dt>
          <dd>{campaign.state === 'sending' && campaign.phase === 'audience' ? 'collecting recipients' : campaign.state}</dd>
        </dl>
        {campaign.state === 'draft' && audience && (
          <div className="ms-count" role="status">
            <span>
              {cursor ? 'Counting… ' : ''}
              {audience.count.toLocaleString('en-US')} {audience.count === 1 ? 'eligible recipient' : 'eligible recipients'}
            </span>
            {fetcher.data?.kind === 'error' && (
              <>
                <p>{fetcher.data.error}</p>
                <a className="ms-link" href={destination('campaign', campaign.id)}>
                  refresh audience
                </a>
              </>
            )}
          </div>
        )}
        {campaign.state !== 'draft' && (
          <p className="ms-progress" role="status">
            {campaign.phase === 'audience' && campaign.state === 'sending'
              ? `${campaign.recipients} recipients found`
              : `${campaign.processed} of ${campaign.recipients} processed`}
          </p>
        )}
      </div>
      <div>
        <p className="ms-message-body">{campaign.body}</p>
        <Dispatch campaign={campaign} ready={ready} hasRecipients={hasRecipients} />
      </div>
    </div>
  );
}

function Dispatch({campaign, ready, hasRecipients}: {campaign: Campaign; ready: boolean; hasRecipients: boolean}) {
  const fetcher = useFetcher<typeof action>();
  const lastAcknowledgement = useRef('');
  const running = fetcher.state !== 'idle';
  const result = fetcher.data;
  useEffect(() => {
    if (
      running ||
      !ready ||
      result?.kind !== 'batch' ||
      result.complete ||
      campaign.state !== 'sending' ||
      result.acknowledgement === lastAcknowledgement.current
    )
      return;
    lastAcknowledgement.current = result.acknowledgement;
    fetcher.submit({intent: 'send', confirm: 'yes', id: campaign.id, revision: String(campaign.revision)}, {method: 'post'});
  }, [campaign.id, campaign.revision, campaign.state, fetcher, ready, result, running]);
  if (campaign.state === 'complete') return null;
  return (
    <fetcher.Form method="post" className="ms-dispatch">
      <input type="hidden" name="id" value={campaign.id} />
      <input type="hidden" name="revision" value={campaign.revision} />
      <input type="hidden" name="intent" value="send" />
      {ready && hasRecipients && (
        <label className="ms-check">
          <input type="checkbox" required name="confirm" value="yes" />{' '}
          {campaign.state === 'draft'
            ? 'I’ve reviewed the message and audience.'
            : 'Continue this campaign from its last saved recipient.'}
        </label>
      )}
      <button className="ms-primary" disabled={running || !ready || !hasRecipients}>
        {running ? 'sending…' : campaign.state === 'draft' ? 'send campaign' : 'resume sending'}
      </button>
      {!ready && (
        <p className="ms-note">
          {campaign.channel === 'rcs'
            ? 'Connect an approved RCS sender and its SMS fallback to send.'
            : 'Connect a production SMS sender to send.'}
        </p>
      )}
      {result?.kind === 'error' && <p role="alert">{result.error}</p>}
    </fetcher.Form>
  );
}

function DeliveryList({rows, direct = false}: {rows: Delivery[]; direct?: boolean}) {
  if (!rows.length) return <p className="ms-empty">No deliveries yet.</p>;
  return (
    <ul className="ms-list">
      {rows.map((row) => (
        <li key={row.id}>
          <div>
            <strong>{row.phone}</strong>
            {direct && <span>{{decision: 'application decision', enrollment: 'announcement opt-in', reply: 'staff reply', campaign: 'campaign'}[row.purpose]}</span>}
            <Stamp value={row.updatedAt} />
            {direct && row.replyBody && <p className="ms-received">{row.replyBody}</p>}
          </div>
          <div className="ms-end">
            <span>
              {row.status}
              {row.actualChannel && ` · ${row.actualChannel.toUpperCase()}`}
            </span>
            {row.errorCode && <small>Twilio {row.errorCode}</small>}
          </div>
        </li>
      ))}
    </ul>
  );
}

type InboxRow = Awaited<ReturnType<typeof listInbox>>['rows'][number] & {requestId: string};

function Inbound({item, ready}: {item: InboxRow; ready: boolean}) {
  const fetcher = useFetcher<typeof action>();
  const [requestId, setRequestId] = useState(item.requestId);
  const [text, setText] = useState('');
  const receipt = fetcher.data?.kind === 'reply' && fetcher.data.requestId === requestId ? fetcher.data : null;
  return (
    <li className="ms-inbound">
      <div className="ms-row">
        <strong>{item.phone}</strong>
        <Stamp value={item.createdAt} />
      </div>
      <p className="ms-received">{item.body || '(empty message)'}</p>
      <small>
        {item.channel.toUpperCase()}
        {item.optOut ? ` · ${item.optOut}` : ''}
      </small>
      {item.replies.map((reply, index) => (
        <div key={index} className="ms-sent-reply">
          <strong>FORMAL</strong>
          <p className="ms-received">
            {reply.body.startsWith(senderPrefix) ? reply.body.slice(senderPrefix.length) : reply.body}
          </p>
          <small>
            {reply.status} · <Stamp value={reply.updatedAt} />
          </small>
        </div>
      ))}
      {ready && !item.optOut && !!item.body.trim() && (
        <details>
          <summary className="ms-link">reply</summary>
          {receipt ? (
            <div className="ms-reply">
              <p role="status">Reply status · {receipt.status}</p>
              <button
                className="ms-link"
                type="button"
                onClick={() => {
                  setRequestId(receipt.nextRequestId);
                  setText('');
                }}
              >
                write another reply
              </button>
            </div>
          ) : (
            <fetcher.Form method="post" className="ms-reply">
              <input type="hidden" name="intent" value="reply" />
              <input type="hidden" name="sid" value={item.sid} />
              <input type="hidden" name="requestId" value={requestId} />
              <label>
                reply to {item.phone}
                <textarea
                  name="text"
                  rows={3}
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  maxLength={1600 - senderPrefix.length}
                  required
                />
              </label>
              <button className="ms-primary" disabled={fetcher.state !== 'idle'}>
                send reply
              </button>
              {fetcher.data?.kind === 'error' && <p role="alert">{fetcher.data.error}</p>}
            </fetcher.Form>
          )}
        </details>
      )}
    </li>
  );
}

export default function Messaging() {
  const screen = useLoaderData<typeof loader>();
  const feedback = useActionData<typeof action>();
  if (screen.view === 'error')
    return (
      <section className="messaging-suite">
        <h1>messaging</h1>
        <p role="status">{screen.error}</p>
        {screen.status === 403 && (
          <Link className="ms-link" to={screen.ownerPortal ? '/owner' : '/network?enter=1&next=/admin/messaging'}>
            staff sign in
          </Link>
        )}
      </section>
    );
  const {view} = screen;
  return (
    <section className="messaging-suite" aria-labelledby="messaging-heading">
      <header className="ms-head">
        <h1 id="messaging-heading">messaging</h1>
        <div className="ms-staff-tools">
          <Link to="/admin/collective">collective roster</Link>
          {screen.ready.ownerPortal ? <Link to="/owner">owner account</Link> : <><CollectiveAccountSettings /><CollectiveSignOut staffReturn={path} /></>}
        </div>
      </header>
      <nav className="ms-nav" aria-label="Messaging">
        <Link aria-current={view !== 'inbox' && view !== 'activity' ? 'page' : undefined} to={path}>
          campaigns
        </Link>
        <Link aria-current={view === 'inbox' ? 'page' : undefined} to={destination('inbox')}>
          inbox
        </Link>
        <Link aria-current={view === 'activity' ? 'page' : undefined} to={destination('activity')}>
          direct sends
        </Link>
        <Link to="/admin/onboarding">onboarding messages</Link>
        <Link to="/admin/messaging-connection">connection</Link>
      </nav>
      {feedback?.kind === 'error' && (
        <p className="ms-notice" role="alert">
          {feedback.error}
        </p>
      )}
      {screen.view === 'campaigns' && (
        <>
          <div className="ms-section-head">
            <h2>campaigns</h2>
            <Link className="ms-primary" to={destination('new')}>
              new campaign
            </Link>
          </div>
          {!screen.ready.sms && <p className="ms-notice">SMS sender setup is pending. You can save drafts now.</p>}
          {screen.page.rows.length ? (
            <ul className="ms-list">
              {screen.page.rows.map((c) => (
                <li key={c.id}>
                  <div>
                    <Link className="ms-title" to={destination('campaign', c.id)}>
                      {c.title}
                    </Link>
                    <span>
                      {audienceLabels[c.audience]} · {channelLabels[c.channel]}
                    </span>
                  </div>
                  <div className="ms-end">
                    <span>{c.state}</span>
                    <Stamp value={c.updatedAt} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="ms-empty">No campaigns on this page.</p>
          )}
          <More next={screen.page.next} view="campaigns" />
        </>
      )}
      {screen.view === 'new' && <CampaignEditor key={screen.id} id={screen.id} />}
      {screen.view === 'edit' && (
        <CampaignEditor key={screen.campaign.id} id={screen.campaign.id} campaign={screen.campaign} />
      )}
      {screen.view === 'activity' && (
        <>
          <div className="ms-section-head">
            <h2>direct sends</h2>
          </div>
          <DeliveryList rows={screen.page.rows} direct />
          <More next={screen.page.next} view="activity" />
        </>
      )}
      {screen.view === 'inbox' && (
        <>
          <div className="ms-section-head">
            <h2>inbox</h2>
          </div>
          {screen.page.rows.length ? (
            <ul className="ms-inbox-list">
              {screen.page.rows.map((item) => (
                <Inbound key={item.sid} item={item} ready={screen.ready.sms} />
              ))}
            </ul>
          ) : (
            <p className="ms-empty">Incoming texts and opt-out messages appear here.</p>
          )}
          <More next={screen.page.next} view="inbox" />
        </>
      )}
      {screen.view === 'campaign' && (
        <>
          <div className="ms-section-head">
            <h2>{screen.campaign.title}</h2>
            {screen.campaign.state === 'draft' && (
              <Link className="ms-link" to={destination('edit', screen.campaign.id)}>
                edit draft
              </Link>
            )}
          </div>
          <CampaignPreview
            key={screen.campaign.id}
            campaign={screen.campaign}
            first={screen.audience}
            ready={screen.ready[screen.campaign.channel]}
          />
          <h3>delivery history</h3>
          <DeliveryList rows={screen.page.rows} />
          <More next={screen.page.next} id={screen.campaign.id} view="campaign" />
        </>
      )}
    </section>
  );
}
