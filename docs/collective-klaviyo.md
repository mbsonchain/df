# FORMAL collective applications in Klaviyo

The Join bubble and `/join` can collect one application email and an optional SMS signup in the same form. An application is recorded in the Shopify-backed review queue before the browser contacts Klaviyo. The applicant can request another SMS signup if that second service is unavailable. Each system reports its own outcome. The browser never grants membership.

## Connect the combined form

1. The live storefront uses **FORMAL Collective Applications** (`S2VUPr`) in the Strikeout Klaviyo account (`R97gaz`). Double opt-in is enabled on this list. The default applies on the canonical HTTPS storefront domains, `desertformal.com` and `www.desertformal.com`. To switch production to another double-opt-in list in this account, set its public ID in Oxygen as `PUBLIC_KLAVIYO_APPLICATION_LIST_ID`.
2. To rehearse SMS on a preview, set `PUBLIC_KLAVIYO_TEST_LIST_ID` to a separate double-opt-in test list in the same account and redeploy. Previews ignore the production list setting and reject both `S2VUPr` and the configured production override as test destinations. Without a valid test list, a configured preview roster accepts email-only applications. The live phone-only embed is disabled on previews.
3. On the combined form, an applicant can select **send me FORMAL texts**, enter a number in international format and review the SMS disclosure. The application posts only the email to `/api/collective/apply`. The server validates the origin and uses Oxygen’s buyer IP to derive a daily pseudonymous rate key. The roster records a pending application once. When the request succeeds, the opted-in browser supplies the same email and phone to Klaviyo and requests SMS marketing only. A `202` means Klaviyo accepted the request. Klaviyo tracks delivery and confirmed consent.
4. If the roster is unavailable, the page offers the FORMAL contact email for applications. On the live storefront the existing phone-only form `T9ERha` remains available as a separate **get SMS updates** choice. A signup in this original form alone does not provide an email to invite.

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

## Account setup on December 8, 2026

The [production application list](https://www.klaviyo.com/list/S2VUPr/settings) was created with double opt-in. The [application decision flow](https://www.klaviyo.com/flow/StpsCz/edit) is a draft. Its custom event will be available for trigger selection once Klaviyo receives the first server-side review event. Rehearse with a designated test profile while the flow is still a draft, then select the event, add the approved and declined branches and verify current SMS consent before enabling delivery.

At the time of review, Klaviyo showed active FORMAL sender IDs in the UK, France, Germany, Denmark and Italy. Its shared US/Canada toll-free registration showed a website-review rejection dated October 16, 2026. Recheck the carrier status in SMS sender settings before enabling US/Canada sends.

## Send application decisions

Approval sends the invitation email through Clerk. The **optional** Klaviyo notice is a separate review event. To enable it, give Oxygen a server-side `KLAVIYO_PRIVATE_API_KEY` scoped to `events:write` for the same Klaviyo account. Review sends the `FORMAL collective application reviewed` metric with a `decision` property of `approved` or `declined` and a stable event ID for safe retries. This event contains no activation link, password or consent changes. An accepted event is queued for processing; message delivery and eligibility are visible in Klaviyo.

Use a metric-triggered flow for this event. Split on the triggering event’s `decision`, then use Klaviyo’s current consent and eligibility filters for the actual channel and message. A permitted approval text can say “your FORMAL collective application was approved. check your email to set up your account.” The approval email already carries the setup link. A decline flow can send the application status through a permitted channel. Keep test messages on designated test profiles while previewing the flow. Do not send marketing or application-status texts beyond the sender’s configured permission and the profile’s consent.

Removing SMS consent affects messaging eligibility only. Removing someone from the collective is a separate staff action in FORMAL. Test roster revocation and SMS opt-out independently.

[Klaviyo Create Event](https://developers.klaviyo.com/en/v2026-04-15/reference/create_event) · [Channel consent](https://help.klaviyo.com/hc/en-us/articles/18681129051803) · [Transactional message settings](https://help.klaviyo.com/hc/en-us/articles/26024442679835)
