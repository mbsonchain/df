import {NetworkSignup} from '~/components/NetworkSignup';

const contactEmail = 'mb@desertformal.com';

export function meta() {
  return [
    {title: 'FORMAL text updates — Join'},
    {name: 'description', content: 'Sign up for optional text updates about FORMAL art, offerings, and the collective.'},
  ];
}

export default function Join() {
  return <article className="sms-policy-page sms-signup-page" aria-labelledby="signup-title">
    <h1 id="signup-title">FORMAL text updates</h1>
    <p>Matteo Salvadei’s art and clothing label sends updates about new work, offerings, and the FORMAL collective.</p>
    <div className="sms-signup-instructions">
      <p>To opt in, enter your mobile phone number in the signup form and select “join.” You agree to recurring promotional texts from FORMAL, including messages sent using automated technology. Consent is optional for purchases and membership.</p>
      <p>Message frequency varies. Message and data rates may apply. Reply STOP to unsubscribe or HELP for help.</p>
    </div>
    <NetworkSignup contactEmail={contactEmail}/>
    <h2>collective membership</h2>
    <p>Membership is by invitation. When applications open, you can request a decision and, if approved, a private account setup link by text. Ongoing promotional texts are a separate choice.</p>
    <p>Questions? Email <a href={`mailto:${contactEmail}`}>{contactEmail}</a>.</p>
  </article>;
}
