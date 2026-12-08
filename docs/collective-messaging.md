# FORMAL collective and messaging

## Start with one owner on preview

FORMAL’s native accounts use Shopify for the member roster and Twilio Verify for SMS verification. Set `FORMAL_IDENTITY_PROVIDER=twilio` to select this mode. The owner signs in at `/owner` using a username, password and a code sent to one phone number configured on the server. The private trial owner flow uses a Shopify app installation to limit verification attempts. An owner with a custom paid Verify service uses Twilio’s configured rate limits. Members use a separate invitation and set their own usernames and passwords.

In Shopify Admin, open **Hydrogen → FORMAL storefront → Storefront settings → Environments and variables**. Add a private custom environment and select the existing `formal-messaging-suite` branch. Use that environment’s generated stable HTTPS URL, including for `/owner`. The shared Preview environment has only per-deployment URLs. Put preview credentials exclusively in this dedicated private environment. Use the Production column only for a later approved release. Mark credentials as secrets in Oxygen and redeploy after changing bindings.

| Setting | Production | Preview |
| --- | --- | --- |
| Identity provider | `FORMAL_IDENTITY_PROVIDER=twilio` | Same setting |
| Storefront origin | `FORMAL_SITE_ORIGIN` set to the canonical FORMAL HTTPS origin | Set both `FORMAL_SITE_ORIGIN` and `FORMAL_VERIFY_PREVIEW_ORIGIN` to the same stable preview HTTPS origin |
| Session signing | `SESSION_SECRET` | Independent `SESSION_SECRET`. Use a strong random value of at least 32 characters in each environment |
| Owner credentials | `FORMAL_OWNER_USERNAME`, `FORMAL_OWNER_PASSWORD` | `FORMAL_PREVIEW_OWNER_USERNAME`, `FORMAL_PREVIEW_OWNER_PASSWORD` |
| Owner SMS destination | `FORMAL_OWNER_PHONE` in E.164 format | `FORMAL_PREVIEW_OWNER_PHONE` set to a phone the tester controls |
| Twilio Verify | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | `TWILIO_PREVIEW_ACCOUNT_SID`, `TWILIO_PREVIEW_AUTH_TOKEN`, `TWILIO_PREVIEW_VERIFY_SERVICE_SID` from your current trial account and its assigned Verify service for the first owner test |
| Private trial owner mode | Leave unset | Set `FORMAL_PREVIEW_VERIFY_TRIAL=true` only for the owner rehearsal with a trial account |
| Eligible destinations | `FORMAL_SMS_SENDING_COUNTRIES` defaults to `US,CA` | Same variable, restricted to the countries under test |

### Private preview using a Twilio trial

1. In Twilio Console, open **Identity → Verify → Overview → Try out Verify**. Select the verified mobile number Matteo will use for owner sign-in. Twilio automatically verifies the signup phone. Under the trial’s API example, copy the `VA…` identifier from its request URL into `TWILIO_PREVIEW_VERIFY_SERVICE_SID`. The current trial supplies a shared service. Creating a custom Verify service and its programmable rate limits requires an upgraded account. [Twilio Verify trial](https://www.twilio.com/docs/usage/trials/try-out-verify)
2. In the private custom Oxygen environment, set `FORMAL_PREVIEW_VERIFY_TRIAL=true`, the preview account SID and auth token, and Matteo’s verified number in `FORMAL_PREVIEW_OWNER_PHONE`. Pin both origin variables to the environment’s stable HTTPS address on a Shopify Oxygen subdomain. One Twilio account is sufficient for this test. Set only the preview-prefixed Twilio credentials in the private environment.
3. Connect the private preview Shopify app installation using the Shopify bindings below. The preview stores owner login attempt counts on this installation, in a preview-only namespace. All browsers share a limit of three verification starts per ten minutes, eight starts per day and five code checks per ten minutes. The test stops if the store cannot reserve an attempt.
4. Redeploy the private environment and open `/owner`. The preview verifies the Twilio account is an active trial before sending or checking a code. Twilio sends its standard trial text to the pinned owner phone. Enter the six-digit code in the same browser where sign-in started.

Trial mode is available only for owner sign-in. Testing invited-member activation or recovery requires a custom Verify service. Paid SMS invitations, campaign delivery and RCS are separate from Verify. Upgrading the account disables trial-mode requests. Remove the trial flag when switching to the paid setup.

### Custom Verify service for a paid environment

Configure the Verify Service’s `formal_owner` rate limit before testing. With the environment’s Twilio credentials in a private shell, run `node scripts/setup-twilio-verify.mjs --preview` for a paid preview or `node scripts/setup-twilio-verify.mjs` for production. Add `--dry-run` to inspect the proposed setup first. Supply the environment’s Verify Service SID to use an existing service. Copy the resulting `VA` SID into the matching Oxygen variable and redeploy. The script configures the service and its rate limits without sending an SMS, charging for a number or upgrading the account. Owner sign-in requires limits of at most three verification starts per 600 seconds and eight per 86,400 seconds. [Twilio Verify service rate limits](https://www.twilio.com/docs/verify/api/programmable-rate-limits)

**Owner acceptance check.** Matteo opens `/owner?next=/admin/messaging-connection` on the configured preview domain, signs in, enters the code received on his phone and opens **connection**. Then he opens `/network/archive` in the same session. Once the roster is connected, he also opens `/admin/collective` and `/admin/messaging`. Signing out at `/owner` should return private routes to sign-in. Keep the current public release on main until Matteo completes the real owner sign-in and confirms access. After that confirmation, configure the separate production bindings, release the tested branch and repeat the check on the canonical domain.

## Connect the roster and sending service

| Oxygen variable | Purpose |
| --- | --- |
| `FORMAL_SHOPIFY_SHOP` | Canonical myshopify.com domain. `PUBLIC_STORE_DOMAIN` can supply it when it uses that hostname. |
| `FORMAL_SHOPIFY_CLIENT_ID`, `FORMAL_SHOPIFY_CLIENT_SECRET` | Credentials for FORMAL’s installed Shopify app. Private app-installation metafields store membership, consent, campaigns, replies and delivery records. Keep the production installation and its identity stable. Use a separate installation on preview. |
| `TWILIO_MESSAGING_SERVICE_SID` | Production SMS Messaging Service with an approved US/Canada sender. Use its `MG` identifier. |
| `TWILIO_API_KEY_SID`, `TWILIO_API_KEY_SECRET` | Optional scoped credentials for API requests. Keep the account auth token configured for webhook signatures and the connection check. If using a restricted key, allow the Verify operations and rate-limit reads used by sign-in. |
| `TWILIO_RCS_MESSAGING_SERVICE_SID` | Optional, separate Messaging Service with an approved branded RCS sender and an eligible SMS fallback sender. |
| `FORMAL_TWILIO_LIVE_SENDS=true` | Enable production sending only when FORMAL is ready to send approved invitations and campaigns from its paid account. |

Configure each production messaging service to send incoming messages by HTTP POST to `https://desertformal.com/api/twilio/inbound`. Enable Advanced Opt-Out and configure STOP, START and HELP replies. FORMAL supplies a delivery-status callback per outbound message. In **Messaging → Connection**, select **check connection** to verify the account and inbound webhook. A trial account can be checked before upgrading. RCS additionally requires Twilio sender approval for the intended markets. Membership decisions use SMS. [Twilio Messaging Services](https://www.twilio.com/docs/messaging/services) · [Twilio RCS and fallback](https://www.twilio.com/docs/rcs/send-an-rcs-message)

## Applications and messages

- At `/join`, applicants give permission for application texts and separately choose whether to receive announcements. When the live roster is unconfigured, the existing Klaviyo form can still offer promotional signup. Existing Klaviyo contacts stay in their original list.
- At `/admin/collective`, staff review applications, send decisions and revoke access. Approval creates a seven-day SMS invitation. An accepted applicant verifies the invited phone and sets a username and password. A returning member uses those credentials to sign in and can request SMS account recovery.
- At `/admin/onboarding`, staff write and preview the approval invitation and decline text. Saving updates future decisions. A retry of an existing decision keeps its original wording. Invitation links, the seven-day setup instruction and opt-out wording are inserted automatically.
- At `/admin/messaging`, staff select a consented audience, preview recipients, save drafts, send campaigns, review delivery history and answer inbound messages. Keep the campaign open during a send. Progress is saved between batches and can be resumed. STOP suppresses messages. START alone does not grant promotional consent.
- The archive gates FORMAL’s cards and detail pages. Its two launch works link to public publishers. Use authenticated private media hosting for future confidential work.

## Existing Clerk installations

Leave `FORMAL_IDENTITY_PROVIDER` unset for Clerk-based accounts. Supply matching `PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, the canonical `FORMAL_SITE_ORIGIN`, and the immutable owner ID in `FORMAL_OWNER_USER_ID`. Owner access requires a verified primary email or phone, enrolled MFA, and a second factor verified in the current Clerk session. Configure phone verification, restricted signup and optional usernames/passwords for invited members. Additional operators can be allowlisted by their Clerk IDs with `FORMAL_STAFF_USER_IDS`. [Clerk session tokens](https://clerk.com/docs/guides/sessions/session-tokens)

## Checks

Run `npm run typecheck`, `node scripts/check-twilio.mjs`, `node scripts/check-twilio-verify.mjs`, `node scripts/check-trial-owner-attempts.mjs` and `node scripts/check-messaging-ledger.mjs`. Build with `npm run build`, then run `node scripts/check-suite-integration.mjs` and `node scripts/check-public-signup.mjs`. These checks use fixtures and intercepted requests. The owner acceptance check above requires the real preview deployment and phone.

[Shopify Oxygen environments](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/environments)
