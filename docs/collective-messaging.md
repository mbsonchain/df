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

### Keep the same account after the trial

Twilio's 30-day trial supports the first private owner test. Upgrade that same Twilio account before the trial expires or its verification units run out to keep receiving codes. Full-account Verify requires its own service. [Twilio trial restrictions](https://www.twilio.com/docs/usage/trials) · [Verify trial](https://www.twilio.com/docs/usage/trials/try-out-verify)

1. After upgrading, run `node scripts/setup-twilio-verify.mjs --preview --after-trial --dry-run` with the current private preview Twilio settings available. Review its plan, then repeat without `--dry-run` to configure the paid preview verification service. This step configures verification; it sends no SMS and enables no campaigns.
2. In the **network** environment, replace `TWILIO_PREVIEW_VERIFY_SERVICE_SID` with the returned service ID, set `FORMAL_PREVIEW_VERIFY_TRIAL=false`, and redeploy. Keep the existing account credentials, owner credentials, and Shopify app installation. Start a fresh owner sign-in to test the new service.
3. For the first public launch, configure the Production column above and use `node scripts/setup-twilio-verify.mjs` with the production Twilio credentials to configure its own Verify service. Finish the sender and webhook steps below before enabling invitations or campaigns. Sender registration for the intended markets is a separate step from account billing and owner verification. [Twilio Verify service rate limits](https://www.twilio.com/docs/verify/api/programmable-rate-limits)

### What carries forward

The archive, application flow, and messaging console deploy from the same code. Within each environment, the installed Shopify app holds member accounts, consent, opt-outs, message wording, drafts, and activity history. Changing the Twilio service leaves those records in place. Active members can sign in with their existing username and password during a messaging outage; owner verification, new phone verifications, password recovery by SMS, and outgoing messages need a working provider.

Keep the private environment for rehearsals and collect real applications in Production from the start. Production has its own installation and records. To bring approved invitation and decline wording across, download the wording file from the preview onboarding editor, import it into the production editor, review both messages, and save. This transfers just the two editable texts. Applicants, consent, passwords, private invitation links, drafts, and activity history stay in the environment where they were created.

**Owner acceptance check.** Matteo opens `/owner?next=/admin/messaging-connection` on the configured preview domain, signs in, enters the code received on his phone and opens **connection**. Then he opens `/network/archive` in the same session. Once the roster is connected, he also opens `/admin/collective` and `/admin/messaging`. Signing out at `/owner` should return private routes to sign-in. Keep the current public release on main until Matteo completes the real owner sign-in and confirms access. After that confirmation, configure the separate production bindings, release the tested branch and repeat the check on the canonical domain.

## Connect the roster and sending service

Use the [US and Canada sender worksheet](us-ca-sender.md) to prepare FORMAL’s use case, example messages and opt-in evidence before upgrading.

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

Run `npm run typecheck`, `node scripts/check-twilio.mjs`, `node scripts/check-twilio-verify.mjs`, `node scripts/check-trial-owner-attempts.mjs`, `node scripts/check-onboarding-transfer.mjs` and `node scripts/check-messaging-ledger.mjs`. Build with `npm run build`, then run `node scripts/check-suite-integration.mjs` and `node scripts/check-public-signup.mjs`. These checks use fixtures and intercepted requests. The owner acceptance check above requires the real preview deployment and phone.

[Shopify Oxygen environments](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/environments)
