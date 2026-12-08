# FORMAL collective applications in Klaviyo

The Join bubble and `/join` can collect one application email and an optional SMS signup in the same form. An application is recorded in the Shopify-backed review queue before the browser contacts Klaviyo. The applicant can request another SMS signup if that second service is unavailable. Each system reports its own outcome. The browser never grants membership.

## Connect the combined form

1. In FORMAL’s Klaviyo account `R97gaz`, choose the dedicated FORMAL application SMS list, enable double opt-in, and confirm the markets/senders, wording and SMS policies for these promotional texts. Copy the actual list ID from Klaviyo. The form ID `T9ERha` and the public account ID `R97gaz` identify different resources.
2. Add the public list ID to Oxygen as `PUBLIC_KLAVIYO_APPLICATION_LIST_ID`. The member application form then offers an unchecked SMS option. When selected, the applicant supplies a number in international format and sees the disclosure before submitting. Private keys never go to the browser. Account email is also used to match the email/phone in Klaviyo, without subscribing the email to marketing.
3. An application posts only the email to `/api/collective/apply`. The server validates the origin and uses Oxygen’s buyer IP to derive a daily pseudonymous rate key. The roster records a pending application once. When the request succeeds, the opted-in browser calls Klaviyo’s client subscriptions endpoint with SMS as the only requested channel. A `202` means the request was accepted; delivery and actual confirmed consent remain in Klaviyo.
4. Without the list setting, a configured roster accepts email-only applications. The existing Klaviyo phone-only form `T9ERha` remains available as a separate **get SMS updates** choice. A signup in that original phone-only form alone does not provide an email to invite. If the roster is unavailable, the page also offers the existing FORMAL contact email for applications.

[Klaviyo Client Subscriptions API](https://developers.klaviyo.com/en/reference/create_client_subscription) · [Oxygen request headers](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/runtime)

## Optional intake for a Klaviyo-hosted application form

Use this path only if form `T9ERha` is also changed to collect a complete application with an email. The combined storefront form already records its applications directly.

1. In Klaviyo, open **Sign-up forms → T9ERha**. Collect the email where the applicant wants to receive their account invitation. Keep the existing SMS consent step and policy links. Collect marketing consents separately from the account email. If the form offers an email-only path, both paths must end at the application submission step.
2. On the final **Submit form** button add the hidden property `formal_application_form` with the value `T9ERha`. Configure earlier steps without this completion property. Klaviyo saves each submitted step, including steps from visitors who later abandon the form. The success message can read “application submitted for review.”
3. Create a segment **FORMAL collective applicants** for profiles with an email and `formal_application_form` equal to `T9ERha`. Start a flow when an applicant joins this segment. An email/SMS subscriber list can also include unrelated subscribers and partial applications; use the completion segment for this flow.
4. Add a **Webhook** action targeting `https://desertformal.com/api/collective/application`, method POST. For rehearsals use an isolated test form/flow with the completion value `T9ERha`, an accessible HTTPS preview endpoint and a separate test roster. Set Oxygen’s server-side `KLAVIYO_APPLICATION_WEBHOOK_SECRET` to a random secret of at least 32 characters. In Klaviyo’s webhook headers set `Authorization` to `Bearer ` followed by the same secret and set `Content-Type` to `application/json`. Retain the secret only in the two services.
5. Set the webhook body to the JSON below. Preview the substitutions with a designated test profile before activating the flow. A successful write or an existing application returns `204`. Check the staff queue for one pending row. If delivery fails, inspect the flow’s webhook activity. The endpoint returns `401` on an incorrect secret, `422` on an incomplete application, and `503` when the roster is unavailable. Replaying a completed application preserves any existing review decision.

```json
{
  "form": "{{ person|lookup:'formal_application_form' }}",
  "email": "{{ person.email }}",
  "profileId": "{{ person.KlaviyoID }}"
}
```

[Hidden submit fields](https://help.klaviyo.com/hc/en-us/articles/4413550187035) · [Multi-step form behavior](https://help.klaviyo.com/hc/en-us/articles/4404256496283) · [Klaviyo profile ID](https://help.klaviyo.com/hc/en-us/articles/12902308138011) · [Flow webhooks](https://developers.klaviyo.com/en/docs/how_to_add_a_webhook_action_to_a_flow)

## Send application decisions

Approval sends the invitation email through Clerk. The **optional** Klaviyo notice is a separate review event. To enable it, give Oxygen a server-side `KLAVIYO_PRIVATE_API_KEY` scoped to `events:write` for the same Klaviyo account. Review sends the `FORMAL collective application reviewed` metric with a `decision` property of `approved` or `declined` and a stable event ID for safe retries. This event contains no activation link, password or consent changes. An accepted event is queued for processing; message delivery and eligibility are visible in Klaviyo.

Use a metric-triggered flow for this event. Split on the triggering event’s `decision`, then use Klaviyo’s current consent and eligibility filters for the actual channel and message. A permitted approval text can say “your FORMAL collective application was approved. check your email to set up your account.” The approval email already carries the setup link. A decline flow can send the application status through a permitted channel. Keep test messages on designated test profiles while previewing the flow. Do not send marketing or application-status texts beyond the sender’s configured permission and the profile’s consent.

Removing SMS consent affects messaging eligibility only. Removing someone from the collective is a separate staff action in FORMAL. Test roster revocation and SMS opt-out independently.

[Klaviyo Create Event](https://developers.klaviyo.com/en/v2026-04-15/reference/create_event) · [Channel consent](https://help.klaviyo.com/hc/en-us/articles/18681129051803) · [Transactional message settings](https://help.klaviyo.com/hc/en-us/articles/26024442679835)
