// Klaviyo's client subscriptions API uses the public account ID. The private key stays on the server.
export async function requestCollectiveSms(email: string, phone: string, list: string) {
  const result = await fetch('https://a.klaviyo.com/client/subscriptions?company_id=R97gaz', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: {'Content-Type': 'application/vnd.api+json', revision: '2026-04-15'},
    body: JSON.stringify({data: {type: 'subscription',
      attributes: {
        custom_source: 'desert FORMAL collective application',
        profile: {data: {type: 'profile', attributes: {
          email, phone_number: phone, subscriptions: {sms: {marketing: {consent: 'SUBSCRIBED'}}},
        }}},
      },
      relationships: {list: {data: {type: 'list', id: list}}},
    }}),
  });
  if (result.status !== 202) throw new Error('Text signup was not accepted.');
}
