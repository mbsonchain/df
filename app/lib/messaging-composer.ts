export const audienceLabels = {
  all: 'Current applicants and members',
  active: 'Active collective members',
  invited: 'Invited applicants',
  pending: 'Pending applicants',
} as const;
export const channelLabels = {sms: 'SMS', rcs: 'RCS with SMS fallback'} as const;
export const senderPrefix = 'FORMAL: ';
export const optOutLine = '\nReply STOP to opt out.';
export const campaignTextLimit = 1600 - senderPrefix.length - optOutLine.length;

export function campaignBody(text: string) {
  return senderPrefix + text.trim() + optOutLine;
}

export function editableBody(body: string) {
  const text = body.startsWith(senderPrefix) ? body.slice(senderPrefix.length) : body;
  return text.endsWith(optOutLine) ? text.slice(0, -optOutLine.length) : text;
}
