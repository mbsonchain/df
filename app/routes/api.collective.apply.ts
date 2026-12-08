import type {ActionFunctionArgs, LoaderFunctionArgs} from 'react-router';
import {applicationConfig, applyForCollective} from '~/lib/collective-apply.server';
import {submitPublicApplication} from '~/lib/collective-roster.server';

export function loader({context}: LoaderFunctionArgs) {
  return Response.json(applicationConfig(context.env), {headers: {'Cache-Control': 'no-store'}});
}

export function action({request, context}: ActionFunctionArgs) {
  return applyForCollective(request, context.env, submitPublicApplication);
}
