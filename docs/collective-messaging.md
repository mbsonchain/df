# FORMAL collective and messaging

## Set up the owner first

Use a preview environment for the first owner sign-in. Keep the existing public release on the main branch until Matteo confirms he can open the archive and staff tools. Use a stable preview hostname with its own Shopify app installation and Clerk instance. Previews never send live Twilio messages.

1. In FORMAL’s Clerk application, enable restricted sign-up, username/password sign-in, phone sign-in, and a second-factor method. Enable phone verification by SMS for invited members. Add the storefront origin and configure the Clerk production domain for the live environment.
2. In Clerk’s **Users** screen, create or select Matteo’s individual account and set his requested username. Use a primary identifier he controls and a private password. Enable MFA on the owner account **before** assigning the owner role. Copy its immutable Clerk user ID. Accounts on development and production instances have different IDs.
3. In Shopify Admin, open **Hydrogen → FORMAL storefront → Storefront settings → Environments and variables**. Set the following values for the intended environment and redeploy. Mark server keys and auth tokens secret. The staff console reads them on the server.

| Oxygen variable | Value |
| --- | --- |
| `FORMAL_SITE_ORIGIN` | Exact HTTPS storefront origin for this environment. |
| `PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` | Matching keys from the same Clerk application. |
| `FORMAL_OWNER_USER_ID` | Matteo's Clerk user ID. The owner has archive and staff access after verified sign-in with MFA. |
| `FORMAL_STAFF_USER_IDS` | Optional comma-separated IDs for additional operators. |
| `FORMAL_SHOPIFY_SHOP` | Canonical myshopify.com domain. The existing `PUBLIC_STORE_DOMAIN` can supply it if it uses that hostname. |
| `FORMAL_SHOPIFY_CLIENT_ID` and `FORMAL_SHOPIFY_CLIENT_SECRET` | Dedicated custom app owned by the store's Shopify organization and installed on the store. Its private app-installation metafields hold the roster, consent, campaigns, inbox and delivery records. Keep using the same installation. |
| `SESSION_SECRET` | The existing stable storefront session secret. |

4. Open `/network?enter=1&next=/admin/messaging-connection` on the configured hostname and sign in. The **connection** page confirms owner access independently of the roster. Open `/network/archive` to test owner access, then `/admin/collective` to check the roster. Sign out and confirm that the preview archive returns to the member sign-in. Assign the production owner ID from the production Clerk instance before publishing the gate.

## Connect Twilio

Add `TWILIO_ACCOUNT_SID` and `TWILIO_AUTH_TOKEN` to the intended Oxygen environment. The auth token is also used to verify signatures from Twilio. Redeploy, open **Messaging → Connection**, and select **check connection**. A verified trial shows **Connected · free trial**. This read-only account check works without a sender or a plan upgrade. The trial's predefined SMS test runs inside the Twilio console.

For actual membership invitations and campaigns:

1. Upgrade the account in Twilio when ready. Create a dedicated Messaging Service for FORMAL and add its approved US/Canada SMS sender. Set `TWILIO_MESSAGING_SERVICE_SID` to that service’s MG identifier. Set `FORMAL_SMS_SENDING_COUNTRIES` to the countries the sender covers (for example `US,CA`).
2. In the service’s inbound settings, select **Send a webhook**, use HTTP POST, and enter `https://desertformal.com/api/twilio/inbound` for the live site. Enable Advanced Opt-Out and configure the sender’s STOP, START and HELP replies. The suite supplies a unique delivery-status callback on each message.
3. If using a restricted Twilio API key for outbound messages, set both `TWILIO_API_KEY_SID` and `TWILIO_API_KEY_SECRET`. Keep the account auth token for inbound signature verification and the owner connection check.
4. To add branded text via RCS, register the FORMAL sender with Twilio for the desired countries. Add the approved RCS sender and an eligible SMS fallback sender to a second Messaging Service, configure its inbound webhook and opt-out, and set `TWILIO_RCS_MESSAGING_SERVICE_SID` to that service. The message editor offers RCS with SMS fallback. Membership decisions use SMS.
5. On the production storefront only, set `FORMAL_TWILIO_LIVE_SENDS=true` when you intend to start sending, then redeploy. Check the connection again after changing settings. An active paid account and configured sender are required for an outbound message. The connection check reports account and webhook configuration; a delivered message is the delivery test.

## Use the suite

- **Applications** at `/join` records a mobile number with permission to text about the application. Applicants choose separately whether to receive recurring announcements. The production storefront keeps the earlier Klaviyo signup available for promotional updates while the roster is unconfigured. Existing Klaviyo contacts stay in their original list.
- **Collective** at `/admin/collective` lets staff hold, approve, decline, resend or revoke. An approval issues a seven-day SMS invitation. A member must verify the invited number before entering. Account settings lets members manage credentials available in the configured Clerk instance.
- **Messaging** at `/admin/messaging` saves drafts, previews recipients and sends to eligible people who opted in to announcements. Select all eligible subscribers, pending applicants, invited applicants or active members. Keep the campaign open during a send. Progress is saved between batches and can be resumed. Review delivery history for individual results.
- **Inbox** shows incoming messages and supports staff replies. STOP suppresses sending across channels. START alone does not grant promotional consent. An uncertain provider response stays recorded for reconciliation before an operator initiates another message.
- The archive restricts the storefront’s cards and detail pages. The two launch works link to publishers whose content is already public. Store any future confidential media in private storage and serve it through authenticated access.

## Checks

Run `npm run typecheck`, `node scripts/check-twilio.mjs`, and `node scripts/check-messaging-ledger.mjs`. Build with `npm run build`, then run `node scripts/check-suite-integration.mjs` and `node scripts/check-public-signup.mjs`. The integration exercise uses test accounts, a simulated Shopify installation and intercepted Twilio requests.

[Shopify Oxygen settings](https://shopify.dev/docs/storefronts/hydrogen/deploy/oxygen/environments) · [Twilio Messaging Services](https://www.twilio.com/docs/messaging/services) · [Twilio RCS and fallback](https://www.twilio.com/docs/rcs/send-an-rcs-message)
