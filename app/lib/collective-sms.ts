import {normalizeCollectivePhone} from './collective-phone';

export const collectiveProductionList = 'S2VUPr';

export function isProductionSmsOrigin(url: string) {
  if (import.meta.env?.VITE_FORMAL_PREVIEW === 'true') return false;
  try {
    const {origin} = new URL(url);
    return origin === 'https://desertformal.com' || origin === 'https://www.desertformal.com';
  } catch { return false; }
}

export function isVerifiedProductionList(list: string) {
  return list.toLowerCase() === collectiveProductionList.toLowerCase();
}

// Klaviyo's client subscriptions API uses the public account ID. The private key stays on the server.
export async function requestCollectiveSms(rawPhone: string, promotional: boolean, list: string, pageUrl = window.location.href) {
  const phone = normalizeCollectivePhone(rawPhone);
  if (!phone || !/^[a-zA-Z0-9]{6,32}$/.test(list)) throw new Error('Invalid text signup.');
  if (isVerifiedProductionList(list) && !isProductionSmsOrigin(pageUrl)) {
    throw new Error('Production text signup is unavailable on this site.');
  }
  const result = await fetch('https://a.klaviyo.com/client/subscriptions?company_id=R97gaz', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: {'Content-Type': 'application/vnd.api+json', revision: '2026-04-15'},
    body: JSON.stringify({data: {type: 'subscription',
      attributes: {
        custom_source: 'desert FORMAL collective application',
        profile: {data: {type: 'profile', attributes: {
          phone_number: phone, subscriptions: {sms: {
            transactional: {consent: 'SUBSCRIBED'},
            ...(promotional ? {marketing: {consent: 'SUBSCRIBED'}} : {}),
          }},
        }}},
      },
      relationships: {list: {data: {type: 'list', id: list}}},
    }}),
  });
  if (result.status !== 202) throw new Error('Text signup was not accepted.');
}
