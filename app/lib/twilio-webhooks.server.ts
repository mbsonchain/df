import {recordTwilioInbound, recordTwilioStatus} from './messaging-store.server';
import {normalizeCollectivePhone} from './collective-phone';
import {trustedTwilioService, twilioDeliveryId, twilioInboundPath, twilioMessageSid, twilioStatusPath, verifiedTwilioForm} from './twilio.server';

const stopKeywords = new Set(['STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT', 'ARRET', 'ARRÊT']);
const knownStatuses = new Set(['accepted', 'scheduled', 'queued', 'sending', 'sent', 'delivered', 'undelivered', 'failed', 'canceled', 'read']);
const headers = {'Cache-Control': 'no-store'};

function optOutType(form: URLSearchParams, body: string): 'STOP' | 'START' | 'HELP' | null {
  const type = form.get('OptOutType');
  if (type === 'STOP' || type === 'START' || type === 'HELP') return type;
  const keyword = body.trim().toUpperCase();
  if (stopKeywords.has(keyword)) return 'STOP';
  if (keyword === 'START' || keyword === 'UNSTOP') return 'START';
  if (keyword === 'HELP' || keyword === 'INFO') return 'HELP';
  return null;
}

function isRcs(form: URLSearchParams) {
  return form.get('ChannelPrefix')?.toLowerCase() === 'rcs' ||
    [form.get('From'), form.get('To')].some(value => value?.startsWith('rcs:'));
}

function webhookFailure(error: unknown) {
  // A transient persistence failure must not acknowledge a delivery receipt or opt-out.
  return error instanceof Response ? error : new Response(null, {status: 503, headers});
}

export async function receiveTwilioInbound(request: Request, env: Env) {
  try {
    const form = await verifiedTwilioForm(env, request, twilioInboundPath);
    if (!trustedTwilioService(env, form)) return new Response(null, {status: 403, headers});
    const sid = form.get('MessageSid') || '';
    const phone = normalizeCollectivePhone((form.get('From') || '').replace(/^rcs:/, ''));
    const body = form.get('Body') ?? '';
    if (!twilioMessageSid.test(sid) || !phone || Array.from(body).length > 1600) return new Response(null, {status: 400, headers});
    await recordTwilioInbound(env, {sid, phone, body, optOut: optOutType(form, body), channel: isRcs(form) ? 'rcs' : 'sms'});
    // Twilio sends its configured keyword response; an empty TwiML result prevents a second reply.
    return new Response('<Response/>', {headers: {...headers, 'Content-Type': 'application/xml; charset=utf-8'}});
  } catch (error) {
    return webhookFailure(error);
  }
}

export async function receiveTwilioStatus(request: Request, env: Env) {
  try {
    const form = await verifiedTwilioForm(env, request, twilioStatusPath);
    const deliveryId = new URL(request.url).searchParams.get('id') || '';
    const sid = form.get('MessageSid') || '';
    if (!twilioDeliveryId.test(deliveryId) || !twilioMessageSid.test(sid)) return new Response(null, {status: 400, headers});
    if (form.has('MessagingServiceSid') && !trustedTwilioService(env, form)) return new Response(null, {status: 403, headers});
    const status = form.get('EventType')?.toUpperCase() === 'READ' ? 'read' : form.get('MessageStatus')?.toLowerCase() || '';
    if (knownStatuses.has(status)) {
      const code = form.get('ErrorCode') || '';
      const channel = isRcs(form) ? 'rcs' : form.get('RawDlrDoneDate') ? 'sms' : null;
      await recordTwilioStatus(env, {deliveryId, sid, status, errorCode: /^\d{1,8}$/.test(code) ? code : null, channel});
    }
    return new Response(null, {status: 204, headers});
  } catch (error) {
    return webhookFailure(error);
  }
}
