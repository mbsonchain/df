export type CollectiveAccess = 'guest' | 'member' | 'denied' | 'owner-security' | 'unavailable';

export function safeCollectiveReturnPath(raw?: string | null) {
  if (raw === '/admin/collective' || raw === '/admin/messaging' || raw === '/admin/messaging-connection' || raw === '/admin/onboarding' || raw === '/network/activate/complete') return raw;
  if (raw && /^\/network\/archive(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(raw)) return raw;
  return '/network/archive';
}
