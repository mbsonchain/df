import {normalizeCollectivePhone, smsSendingCountries, supportsCollectiveSms} from './collective-phone';
import {isProductionSmsOrigin} from './collective-sms';

declare global {
  interface Env {
    KLAVIYO_PRIVATE_API_KEY?: string;
    KLAVIYO_TEST_PRIVATE_API_KEY?: string;
  }
}

type Decision = {phone: string; changeId: string; occurredAt: string} & (
  {decision: 'approved'; activationUrl: string} | {decision: 'declined'}
);

export async function publishKlaviyoDecision(env: Env, event: Decision): Promise<'queued' | 'not-configured'> {
  const live = isProductionSmsOrigin(env.FORMAL_SITE_ORIGIN || '');
  const key = live ? env.KLAVIYO_PRIVATE_API_KEY : env.KLAVIYO_TEST_PRIVATE_API_KEY;
  if (!key || !supportsCollectiveSms(event.phone, smsSendingCountries(env))) return 'not-configured';
  if (!normalizeCollectivePhone(event.phone)) throw new Error('Invalid application phone.');
  const properties = event.decision === 'approved'
    ? {decision: event.decision, activation_url: event.activationUrl}
    : {decision: event.decision};
  const response = await fetch('https://a.klaviyo.com/api/events', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Klaviyo-API-Key ${key}`,
      'Content-Type': 'application/vnd.api+json',
      Accept: 'application/vnd.api+json',
      revision: '2026-04-15',
    },
    body: JSON.stringify({data: {type: 'event', attributes: {
      metric: {data: {type: 'metric', attributes: {name: live ? 'FORMAL collective SMS application reviewed' : 'FORMAL collective SMS application reviewed (test)'}}},
      profile: {data: {type: 'profile', attributes: {phone_number: event.phone}}},
      properties, unique_id: event.changeId, time: event.occurredAt,
    }}}),
  });
  if (response.status !== 202) throw new Error('Klaviyo did not accept the SMS event.');
  return 'queued';
}
