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

export function renderDecision(decision: Decision, copy: string, inviteDisplay = invitationPreview) {
  const invitation = decision === 'approved' ? ' Set up your account within 7 days: ' + inviteDisplay : '';
  return senderPrefix + copy.trim() + invitation + ' ' + optOutLine.trim();
}
