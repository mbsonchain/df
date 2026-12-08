# FORMAL collective and messaging

## Start with one owner on preview

FORMAL’s native accounts use Shopify for the member roster and Twilio Verify for SMS verification. Set `FORMAL_IDENTITY_PROVIDER=twilio` to select this mode. The owner signs in at `/owner` using a username, password and a code sent to one phone number configured on the server. Owner authentication works before the Shopify roster is connected. Members use a separate invitation and set their own usernames and passwords.

In Shopify Admin, open **Hydrogen → FORMAL storefront → Storefront settings → Environments and variables**. Add a private custom environment and select the existing `formal-messaging-suite` branch. Use that environment’s generated stable HTTPS URL, including for `/owner`. The shared Preview environment has only per-deployment URLs. Put preview credentials exclusively in this dedicated private environment. Use the Production column only for a later approved release. Mark credentials as secrets in Oxygen and redeploy after changing bindings.

| Setting | Production | Preview |
| --- | --- | --- |
| Identity provider | `FORMAL_IDENTITY_PROVIDER=twilio` | Same setting |
| Storefront origin | `FORMAL_SITE_ORIGIN` set to the canonical FORMAL HTTPS origin | Set both `FORMAL_SITE_ORIGIN` and `FORMAL_VERIFY_PREVIEW_ORIGIN` to the same stable preview HTTPS origin |
| Session signing | `SESSION_SECRET` | Independent `SESSION_SECRET`. Use a strong random value of at least 32 characters in each environment |
| Owner credentials | `FORMAL_OWNER_USERNAME`, `FORMAL_OWNER_PASSWORD` | `FORMAL_PREVIEW_OWNER_USERNAME`, `FORMAL_PREVIEW_OWNER_PASSWORD` |
| Owner SMS destination | `FORMAL_OWNER_PHONE` in E.164 format | `FORMAL_PREVIEW_OWNER_PHONE` set to a phone the tester controls |
| Twilio Verify | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | `TWILIO_PREVIEW_ACCOUNT_SID`, `TWILIO_PREVIEW_AUTH_TOKEN`, `TWILIO_PREVIEW_VERIFY_SERVICE_SID` from the trial account and Verify Service used for testing |
| Eligible destinations | `FORMAL_SMS_SENDING_COUNTRIES` defaults to `US,CA` | Same variable, restricted to the countries under test |

One Twilio trial account is sufficient for the first owner test. Set only the preview-prefixed Twilio bindings in the private environment. When preparing production, keep its credentials in Production and remove or rotate the test bindings before reusing the account there.

Use a Verify Service SID beginning with `VA`. On a Twilio trial, the test destination must already be verified in that account. The preview can send actual verification codes to its own test phones. It cannot send production announcements or membership invitations.

Configure the Verify Service’s `formal_owner` rate limit before testing. In a private shell with the environment’s Twilio credentials available, run `node scripts/setup-twilio-verify.mjs --preview` for preview or `node scripts/setup-twilio-verify.mjs` for production. Add `--dry-run` to inspect the proposed setup first. Supply the environment’s Verify Service SID to use an existing service. Copy the resulting `VA` SID into the matching Oxygen variable and redeploy. The script configures the service and its rate limits without sending an SMS, charging for a number or upgrading the account. Owner sign-in requires limits of at most three verification starts per 600 seconds and eight per 86,400 seconds. [Twilio Verify service rate limits](https://www.twilio.com/docs/verify/api/programmable-rate-limits)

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
- At `/admin/messaging`, staff select a consented audience, preview recipients, save drafts, send campaigns, review delivery history and answer inbound messages. Keep the campaign open during a send. Progress is saved between batches and can be resumed. STOP suppresses messages. START alone does not grant promotional consent.
- The archive gates FORMAL’s cards and detail pages. Its two launch works link to public publishers. Use authenticated private media hosting for future confidential work.

## Existing Clerk installations

Leave `FORMAL_IDENTITY_PROVIDER` unset for Clerk-based accounts. Supply matching `PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY`, the canonical `FORMAL_SITE_ORIGIN`, and the immutable owner ID in `FORMAL_OWNER_USER_ID`. Owner access requires a verified primary email or phone, enrolled MFA, and a second factor verified in the current Clerk session. Configure phone verification, restricted signup and optional usernames/passwords for invited members. Additional operators can be allowlisted by their Clerk IDs with `FORMAL_STAFF_USER_IDS`. [Clerk session tokens](https://clerk.com/docs/guides/sessions/session-tokens)

## Checks

Run `npm run typecheck`, `node scripts/check-twilio.mjs`, `node scripts/check-twilio-verify.mjs` and `node scripts/check-messaging-ledger.mjs`. Build with `npm run build`, then run `node scripts/check-suite-integration.mjs` and `node scripts/check-public-signup.mjs`. These checks use fixtures and intercepted requests. The owner acceptance check above requires the real preview deployment and phone.

[Shopify Oxygen environments](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/environments)
