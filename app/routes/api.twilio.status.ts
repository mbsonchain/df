import type {ActionFunctionArgs, LoaderFunctionArgs} from 'react-router';
import {receiveTwilioStatus} from '~/lib/twilio-webhooks.server';

export function loader({request, context}: LoaderFunctionArgs) {
  return receiveTwilioStatus(request, context.env);
}

export function action({request, context}: ActionFunctionArgs) {
  return receiveTwilioStatus(request, context.env);
}
