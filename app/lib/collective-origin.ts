export function isProductionSmsOrigin(url: string) {
  if (import.meta.env?.VITE_FORMAL_PREVIEW === 'true') return false;
  try {
    const {origin} = new URL(url);
    return origin === 'https://desertformal.com' || origin === 'https://www.desertformal.com';
  } catch { return false; }
}

export function matchesCollectiveOrigin(requestUrl: string, configured?: string) {
  if (!configured) return false;
  try {
    const site = new URL(configured);
    return site.protocol === 'https:' && site.href === site.origin + '/' &&
      new URL(requestUrl).origin === site.origin;
  } catch {return false;}
}
