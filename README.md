# Formal / Desert Formal

Custom Shopify Hydrogen storefront, hosted on Shopify Oxygen at desertformal.com. Source and revision history are saved in GitHub: mbsonchain/df.

## Public release — October 14, 2026

The current site is publicly accessible at desertformal.com: Home, Gallery, About, Network, Conamore, product study pages and Store. Navigation, the wordmark and the flower are active. This release includes the supplied pink brush anarchy overlay, eight clocks ordered by current time, regional brand names, the latest About copy and the phone wordmark sizing from the mobile preview.

The full site is enabled by default in production and preview builds. To intentionally restore the earlier homepage-only policy, build with `VITE_FORMAL_HOME_ONLY=true`; local development stays open. The flag is compiled into server and client consistently. Visitor query parameters cannot change access.

## Working on the site

Use Node.js 24 LTS and `npm ci`. Link with `shopify hydrogen link`, then pull the appropriate environment with `shopify hydrogen env pull`. Keep `.env`, `.shopify/`, tokens and deployment logs private.

- `npm run dev`: local development.
- `npm run typecheck`: TypeScript and route checks.
- `node scripts/check-launch.mjs`: public access and optional homepage-only checks.
- `node scripts/check-cart.mjs`: cart lookup recovery checks.
- `npm run build`: complete production build.
- `VITE_FORMAL_HOME_ONLY=true npm run build`: optional homepage-only build.

Design updates belong on preview branches. GitHub Actions deploys an immutable Oxygen preview for each push; previous preview URLs retain their earlier content. The main branch deploys to desertformal.com. Publish preview work to main only when requested.

The independent desert-formal-mobile branch provides the phone frame used for design review. The public site serves the responsive desktop implementation at every screen size, including the phone sizing adopted from that branch; it does not use the preview frame.

## Content and saved progress

Content is kept in `app/content/`. The Gallery contains design studies. The Network uses the Carlos film as its public entrance and `app/content/network-work.server.ts` as its member archive. Each work has its own checked route at `/network/work/:slug`. Add a work there to publish its card and detail page together. The original publishers distribute the two launch works publicly. Future unreleased files need private media storage and expiring delivery URLs if the media itself must be restricted.

See PROGRESS.md for the accepted direction. Preserve the original Strikeout theme backups. The site retains its existing noindex, nofollow setting during this design stage.

## Collective operations

1. Install a dedicated custom app owned by the store’s Shopify organization on the store. Its **app-installation metafields** hold applications, review decisions and membership. Use the same installation across production deployments. Record its client ID and secret in the corresponding Oxygen environment. The server obtains and renews Admin tokens with the client credentials grant. Keep preview applications in a different installation. The public Storefront API token is for commerce.
2. Configure Clerk for restricted signup, verified mobile numbers and SMS codes. Enable usernames and passwords for members who set them. Keep email optional and disable email-based member verification and recovery. Set the production frontend domain and allow the storefront origin. Add the operator's Clerk user ID to the staff allowlist. Staff can review applications without belonging to the collective. Use a Clerk development instance for rehearsal.
3. Configure the Oxygen runtime environment below. Set `FORMAL_SITE_ORIGIN` to the exact HTTPS storefront origin for each environment. Use a stable preview hostname when rehearsing invitation links. Deploy after changing environment variables.
4. Configure the existing Klaviyo account for application texts and decision messages following [the Klaviyo setup](docs/collective-klaviyo.md). The application and review are tied to the applicant’s mobile number. Keep consent for promotional texts separate. A reviewer decides who can enter.
5. Open `/admin/collective` as staff. Approval queues an SMS containing an expiring invitation. The applicant opens it and verifies the invited number with a code sent by SMS. The review page supports holding, declining, resending and revoking. The next protected request checks the current membership.

| Oxygen setting | Use |
| --- | --- |
| `FORMAL_SHOPIFY_SHOP` | Canonical `*.myshopify.com` domain of the roster store. `PUBLIC_STORE_DOMAIN` can supply it when it already uses that hostname. |
| `FORMAL_SHOPIFY_CLIENT_ID`, `FORMAL_SHOPIFY_CLIENT_SECRET` | Dedicated roster app on that store. Keep the secret server-side. |
| `PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | Publishable and server keys from the same Clerk instance. |
| `FORMAL_SITE_ORIGIN` | Exact storefront origin, such as `https://desertformal.com`. |
| `FORMAL_STAFF_USER_IDS` | Comma-separated Clerk user IDs authorized to review applications. |
| `SESSION_SECRET` | Hydrogen’s existing session secret. Keep it stable. |
| `PUBLIC_KLAVIYO_TEST_LIST_ID` | Optional separate double-opt-in test list for preview SMS. Without it, previews record test applications with SMS delivery paused. The production list, its override and the live embed are excluded from previews. |
| `PUBLIC_KLAVIYO_APPLICATION_LIST_ID` | Optional production override. The live storefront defaults to FORMAL Collective Applications (`S2VUPr`, double opt-in) in account `R97gaz`. |
| `KLAVIYO_PRIVATE_API_KEY` | Server-only `events:write` key for production application decisions and invitation SMS events. |
| `KLAVIYO_TEST_PRIVATE_API_KEY` | Server-only test event key for the preview decision flow. |
| `FORMAL_SMS_SENDING_COUNTRIES` | Comma-separated country codes for verified, active SMS senders. Enable US and CA once Klaviyo confirms the shared number is active. |
| `KLAVIYO_APPLICATION_WEBHOOK_SECRET` | Shared secret if using an authenticated Klaviyo-hosted intake flow. |

Before publishing, submit a designated test application on the preview, approve it as staff, activate the invitation, open both works, return to the same card and revoke the test member. Keep production subscriber lists and production roster data separate from preview tests.

## Strikeout live catalog embed

`/embed/network` renders the public Carlos entrance without site navigation or clocks. **Enter** opens the top-level storefront for sign-in. The member archive is available on the storefront itself.

Only this exact route permits framing by `https://strikeout.us` and `https://www.strikeout.us` (plus the local Strikeout preview origins during development). Other routes retain `frame-ancestors 'none'`. Its scoped stylesheet does not change the normal network page. Strikeout shows a desktop-only notice on mobile instead of loading this view.
