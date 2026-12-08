export type CollectiveAccess = 'guest' | 'member' | 'denied' | 'unavailable';

export function safeCollectiveReturnPath(raw?: string | null) {
  if (raw === '/admin/collective' || raw === '/network/activate/complete') return raw;
  if (raw && /^\/network\/work\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(raw)) return raw;
  return '/network';
}
