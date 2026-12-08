# FORMAL collective applications in Klaviyo

The Join bubble and `/join` accept an international mobile number. Applicants explicitly request texts about their decision and account setup. An independent, unchecked box allows recurring promotional messages. The server validates the number and current consent version, then saves a pending application under the normalized E.164 number in the private Shopify roster. Only staff can grant membership.

## Storefront SMS setup

1. Production uses **FORMAL Collective Applications** (`S2VUPr`) in the Strikeout account (`R97gaz`). Its marketing opt-in setting is double opt-in. The production list is available only on the canonical HTTPS storefront domains `desertformal.com` and `www.desertformal.com`. A valid `PUBLIC_KLAVIYO_APPLICATION_LIST_ID` overrides that list on production. Preview SMS requires a separate `PUBLIC_KLAVIYO_TEST_LIST_ID` and a designated test phone. Previews never post to the live list. Without a separate list, previews accept phone applications and report that SMS delivery is unavailable.
2. `FORMAL_SMS_SENDING_COUNTRIES` controls the countries where the storefront requests Klaviyo SMS signup. Its default is `GB,FR,DE,DK,IT`, the countries with active FORMAL sender IDs observed on December 8, 2026. A comma-separated ISO country list replaces the defaults. An empty value pauses all SMS signups. To open US and Canada, add `US,CA` to the setting once carrier registration is approved and the appropriate delivery flows are ready. Keep the setting aligned with the actual sender configuration. A Canadian or US number is identified by its country and national numbering plan, independently of other countries sharing +1.
3. Before submitting, applicants with a number outside the enabled countries see that text delivery is unavailable. Their application can still be saved for review. Once service opens, they can submit the same number to request text signup. A repeated application preserves the previous review status.
4. After the roster accepts an application, the eligible browser requests Klaviyo `sms.transactional` consent for that phone. It includes `sms.marketing` only if the applicant selected promotions. A `202` confirms acceptance of the request. Actual channel eligibility and delivery are tracked by Klaviyo. A provider failure leaves the application saved and offers **retry text signup**. The client never grants access or decides membership.
5. Klaviyo records transactional consent on the profile using single opt-in. This alone does not add the person to the marketing list. Marketing confirmations depend on the list and the sender type. One-way branded sender IDs cannot receive replies and can use single opt-in even on a double opt-in list. Use unsubscribe links for these senders. A transactional-only profile needs a Klaviyo-approved transactional message in a metric-triggered flow. Confirm account-plan eligibility, approved message status and sender readiness before enabling live decisions. Clerk separately verifies phone ownership during account setup.

[Klaviyo Client Subscriptions API](https://developers.klaviyo.com/en/v2026-04-15/reference/create_client_subscription) · [Klaviyo transactional consent](https://help.klaviyo.com/hc/en-us/articles/31583129959195) · [SMS opt-in methods by sender type](https://help.klaviyo.com/hc/en-us/articles/27902671291419) · [Oxygen request headers](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/runtime)

## Optional intake for a Klaviyo-hosted form

The storefront already records applications directly. The existing hosted form `T9ERha` collects promotional consent. To use it as an application source, first change its phone field to collect transactional SMS consent for decisions and account setup, with its own optional promotional consent. Include the same disclosures and SMS policy links. Existing marketing subscribers should enter the application themselves.

1. Add two hidden completion properties on the final **Submit form** step after application-SMS assent: `formal_application_form` = `T9ERha` and `formal_application_sms_consent` = `collective-application-sms-2026-12-08`. Build a segment requiring both exact values and a phone number. Use a segment-entry webhook rather than a list-entry webhook, since transactional-only profiles may never join a list.
2. Configure a webhook flow action to POST to `https://desertformal.com/api/collective/application`. Give Oxygen a random server-side `KLAVIYO_APPLICATION_WEBHOOK_SECRET` of at least 32 characters. In Klaviyo set the `Authorization` header to `Bearer ` plus that secret and set `Content-Type` to `application/json`. Test with a separate preview form, secret, roster and designated test profile before activating a live action.
3. Set the webhook body below. Klaviyo supplies the profile, phone and completed-form consent version. A successful or duplicate application returns `204`, invalid/incomplete submissions return `422`, incorrect authorization returns `401`, and temporary storage failure returns `503`. Replaying an application preserves staff decisions.

```json
{
  "form": "{{ person|lookup:'formal_application_form' }}",
  "consentVersion": "{{ person|lookup:'formal_application_sms_consent' }}",
  "phone": "{{ person.phone_number }}",
  "profileId": "{{ person.KlaviyoID }}"
}
```

[Hidden submit fields](https://help.klaviyo.com/hc/en-us/articles/4413550187035) · [Multi-step form behavior](https://help.klaviyo.com/hc/en-us/articles/4404256496283) · [Klaviyo profile ID](https://help.klaviyo.com/hc/en-us/articles/12902308138011) · [Flow webhooks](https://developers.klaviyo.com/en/docs/how_to_add_a_webhook_action_to_a_flow)

## Account setup on December 8, 2026

The [production application list](https://www.klaviyo.com/list/S2VUPr/settings) was created with double opt-in. The [application decision flow](https://www.klaviyo.com/flow/StpsCz/edit) is a draft. Its custom event will be available for trigger selection once Klaviyo receives the first server-side review event. Rehearse with a designated test profile while the flow is still a draft, then select the event, add the approved and declined branches and verify current SMS consent before enabling delivery.

At the time of review, Klaviyo showed active FORMAL sender IDs in the UK, France, Germany, Denmark and Italy. Its shared US/Canada toll-free registration was resubmitted on December 8, 2026 after the public signup was updated and the FORMAL brand identified. Klaviyo returned another website-review rejection and both countries showed Action required. Keep US/Canada paused until the sender is Active in Klaviyo.

## Send application decisions

Set the canonical HTTPS origin in Oxygen as `FORMAL_SITE_ORIGIN`. Give the live Oxygen environment a private Klaviyo key with `events:write` in `KLAVIYO_PRIVATE_API_KEY`. For rehearsals, configure the preview's own HTTPS origin and a separate `KLAVIYO_TEST_PRIVATE_API_KEY`. The preview publishes a different metric. Restrict its test flow to designated test profiles.

1. In Klaviyo, select the metric **FORMAL collective SMS application reviewed** as the trigger. A preview uses **FORMAL collective SMS application reviewed (test)**. After the first event reaches that environment, the metric and its event properties become available to the flow builder. Keep the messages in draft during setup. Allow a profile to enter again for subsequent invitation events.
2. Split on the triggering event property `decision`. Use an SMS action for each branch. The approval event includes `activation_url` and the decline event contains only the decision. For the approval text, open **Preview & test** and insert the triggering event's **activation_url** variable. Use the clean variable value, with no tracking parameters appended.
3. Example approval copy is “FORMAL: your collective application was approved. Set up your account within seven days: {{ event.activation_url }}”. Example decline copy is “FORMAL: your collective application was reviewed and hasn’t been approved.” Include the opt-out wording or unsubscribe link required for the sending country. Request Klaviyo's transactional designation for each application-status message and confirm approval, current SMS eligibility and sender registration before enabling delivery.
4. Review the first designated tester in Klaviyo's flow activity. The staff queue reports **SMS event queued** after Klaviyo accepts the request. Klaviyo's message activity shows whether it delivered, deferred, skipped or failed the text. A queued event does not require the applicant to enter the network. The setup link and the approved number still have to pass verification.

## Staff review and invitation recovery

Open `/admin/collective` using an account whose Clerk user ID is included in Oxygen's server-only `FORMAL_STAFF_USER_IDS`. The queue displays the phone, status and application date. **Hold** keeps the application pending without triggering a message. **Approve** creates a seven-day, single-use setup link. An applicant must verify that same phone before it can activate the account. **Decline** records the decision and queues the short status text.

**Retry SMS event** retries a pending event with the same event ID and setup link after a provider failure or configuration change. **Resend** issues a fresh link, invalidates the previous link immediately and creates a new event. For an expired link, use **Resend**. **Revoke** invalidates an outstanding invitation or active membership immediately. Historic email-only accounts need a phone application and staff approval before entering this network.

The roster keeps its SMS consent timestamp, consent version and normalized phone in the FORMAL Shopify app's private installation metafields. An activation link is visible to the receiving phone and the Klaviyo account's authorized event/flow operators. The staff queue omits it. The private roster clears the outgoing token after Klaviyo confirms event submission and uses a digest to verify it during its remaining lifetime. A profile's messaging consent and an active member's access are managed independently.

[Klaviyo Create Event](https://developers.klaviyo.com/en/v2026-04-15/reference/create_event) · [Event variables in SMS](https://help.klaviyo.com/hc/en-us/articles/115002779071) · [Transactional SMS consent](https://help.klaviyo.com/hc/en-us/articles/31583129959195)
