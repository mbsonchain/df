import type {ActionFunctionArgs} from 'react-router';
import {receiveKlaviyoApplication} from '~/lib/collective-klaviyo-intake.server';
import {recordApplication} from '~/lib/collective-roster.server';

export function action({request, context}: ActionFunctionArgs) {
  return receiveKlaviyoApplication(request, context.env, recordApplication);
}

export function loader() {
  return new Response(null, {status: 405, headers: {Allow: 'POST', 'Cache-Control': 'private, no-store'}});
}
