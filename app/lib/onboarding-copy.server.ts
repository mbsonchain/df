import {readField, writeFields} from './collective-shopify.server';
import {copyLimit, defaults, type OnboardingCopy} from './onboarding-copy';

const readCopy = (env: Env) => readField<OnboardingCopy>(env, 'msg_templates', 'onboarding');

export async function getOnboardingCopy(env: Env) {
  const field = await readCopy(env);
  return {copy: field.value ?? defaults, revision: field.digest ?? 'initial'};
}

export async function saveOnboardingCopy(env: Env, revision: string, input: OnboardingCopy) {
  const copy = {approved: input.approved.trim(), declined: input.declined.trim()};
  for (const text of Object.values(copy)) {
    if (!text || text.length > copyLimit) {
      throw new Response(`Enter between 1 and ${copyLimit} characters for each message.`, {status: 422});
    }
  }
  const field = await readCopy(env);
  if (revision !== (field.digest ?? 'initial') || !await writeFields(env, [{...field, value: copy}])) {
    throw new Response('These messages changed since you opened the editor. Reload the saved wording before editing again.', {status: 409});
  }
}
