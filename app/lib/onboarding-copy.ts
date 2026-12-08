import {senderPrefix, optOutLine} from './messaging-composer';

export type Decision = 'approved' | 'declined';
export type OnboardingCopy = Record<Decision, string>;

export const defaults: OnboardingCopy = {
  approved: 'your collective application is approved.',
  declined: 'thank you for applying to the collective. We are unable to offer you membership at this time.',
};

// Leave room in Twilio's 1,600-character limit for the full, recipient-specific setup URL.
export const copyLimit = 1000;
export const invitationPreview = '[personal invitation link]';
export const transferLimit = 16 * 1024;

export function exportOnboardingCopy({approved, declined}: OnboardingCopy) {
  return JSON.stringify({version: 1, approved, declined}, null, 2) + '\n';
}

export function importOnboardingCopy(contents: string): OnboardingCopy {
  if (new TextEncoder().encode(contents).length > transferLimit) throw new Error('Choose a wording file of 16 KB or less.');
  let doc: unknown;
  try { doc = JSON.parse(contents); }
  catch { throw new Error('Choose a JSON wording file downloaded from FORMAL.'); }

  if (!doc || typeof doc !== 'object' || Object.keys(doc).length !== 3 ||
      !('version' in doc) || doc.version !== 1 || !('approved' in doc) || !('declined' in doc)) {
    throw new Error('This file does not use the supported FORMAL wording format.');
  }
  const {approved, declined} = doc;
  if (typeof approved !== 'string' || typeof declined !== 'string' ||
      !approved.trim() || !declined.trim() || approved.length > copyLimit || declined.length > copyLimit) {
    throw new Error(`Both messages must contain between 1 and ${copyLimit} characters.`);
  }
  return {approved, declined};
}

export function renderDecision(decision: Decision, copy: string, inviteDisplay = invitationPreview) {
  const invitation = decision === 'approved' ? ' Set up your account within 7 days: ' + inviteDisplay : '';
  return senderPrefix + copy.trim() + invitation + ' ' + optOutLine.trim();
}
