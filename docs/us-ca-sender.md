# FORMAL US and Canada SMS sender

Use this draft when registering one toll-free number for FORMAL’s membership decisions and optional announcements. The trial can test an owner verification code with Twilio’s template. FORMAL can prepare and preview custom messages now. Live delivery from the toll-free number starts after Twilio approves the registration. [Twilio trial restrictions](https://www.twilio.com/docs/usage/trials) · [Toll-free registration guide](https://www.twilio.com/docs/messaging/compliance/toll-free/console-onboarding)

## Filing details

| Twilio field | FORMAL’s draft |
| --- | --- |
| Business identity | Dopo operates FORMAL. At filing, the owner confirms the exact legal name and entity type on the registration record, enters the physical business address and supplies the registration number in Twilio where required. |
| Website and contact | [desertformal.com](https://desertformal.com), mb@desertformal.com. The owner supplies the authorized contact name and phone in Twilio. |
| Destination and volume | United States and Canada. The owner estimates monthly decision texts plus the number of announcement recipients multiplied by expected sends. |
| Use case | People apply to the FORMAL collective and request a decision by text. Approved applicants receive a private seven-day account setup link. Only people who separately choose promotional texts receive recurring announcements about FORMAL art, releases and events. Owner and member verification codes use Twilio Verify. |
| Opt-in method | Web form. Show the mobile number field, both empty consent boxes, the submit button, the frequency and rate disclosure, STOP/HELP instructions and links to the policies. |
| Policies | [SMS privacy](https://desertformal.com/sms-privacy) · [SMS terms and help](https://desertformal.com/sms-terms) |

## Messages to show the reviewer

The first example uses the default approval wording from the onboarding editor. If the owner changes it, use the saved preview in the submission. The bracketed value represents the private link unique to each invite.

> FORMAL: your collective application is approved. Set up your account within 7 days: [personal invitation link] Reply STOP to opt out.

When a person opts into recurring announcements with the live sender enabled, the enrollment confirmation reads as follows. [Twilio confirmation requirements](https://www.twilio.com/docs/api/errors/30503)

> FORMAL: You're subscribed to recurring FORMAL announcements. Frequency varies. Msg & data rates may apply. Reply HELP for help or STOP to opt out.

Example announcement for active members who also opted into promotional texts.

```text
FORMAL: Ghost Town is in the collective archive. Sign in at https://desertformal.com/network to see it.
Reply STOP to opt out.
```

## Proof of signup

As checked December 8, 2026, the public [join page](https://desertformal.com/join) offers Klaviyo promotional updates and says membership applications will open later. The public policies identify Matteo Salvadei as operator. The private network preview contains the new membership opt-in and identifies Dopo as operator.

The [proposed application form screenshot](us-ca-application-preview.png) shows the native form with an empty phone field, both choices unchecked and the policy links visible. It was captured from the site code using a test configuration.

At filing, provide the public link to the released native form, or host the screenshot at a public URL if it still matches the intended form. Check that the proof and both policies open while signed out and identify the same business and uses. The current promotional form alone cannot demonstrate how an applicant requested a membership decision by SMS. [Twilio guidance on opt-in evidence](https://www.twilio.com/docs/api/errors/30842)

Confirm the invitation, optional announcement consent and opt-out behavior against what applicants will actually experience. The native form shows an application receipt on screen. When documenting the opt-in flow, distinguish that receipt from the later decision sent by text. [Twilio verification checklist](https://help.twilio.com/articles/13264118705051-Required-Information-for-Toll-Free-Verification)

## When ready to register

Upgrade the existing Twilio account, complete the business compliance profile and select or purchase an SMS-capable toll-free number. In **Communications → Numbers & senders → Registrations → Toll free**, select it, add the verified business details, message samples and public opt-in evidence, then submit. Wait for approval and connect the approved number to the production Messaging Service before testing delivery to consenting US and Canadian recipients. [Twilio registration steps](https://www.twilio.com/docs/trust-hub/registrations/toll-free) · [FORMAL messaging setup](collective-messaging.md)
