import type {ActionFunctionArgs, LoaderFunctionArgs} from 'react-router';
import {receiveTwilioInbound} from '~/lib/twilio-webhooks.server';

export function loader({request, context}: LoaderFunctionArgs) {
  return receiveTwilioInbound(request, context.env);
}

export function action({request, context}: ActionFunctionArgs) {
  return receiveTwilioInbound(request, context.env);
}
