import {Link} from 'react-router';

export function meta() {return [{title: 'FORMAL SMS terms'}];}

export default function SmsTerms() {
  return <article className="sms-policy-page" aria-labelledby="sms-policy-title">
<h1 id="sms-policy-title">FORMAL SMS terms</h1>
<p>Last updated December 8, 2026</p>
<p>The desert FORMAL network text-message program is operated by Matteo Salvadei under the FORMAL name. When you apply with your mobile number and select application texts, you authorize automated messages about your FORMAL collective application, including your decision and a private account setup link if approved. If you also select promotional texts, you authorize recurring automated messages about FORMAL art, releases and events. These are separate choices.</p>
<h2>joining</h2>
<p>On the <Link to="/join">collective application page</Link>, enter your mobile number with its country code and choose the texts you want to receive.</p>
<p>Consent to receive text messages is not a condition of purchasing anything. Message frequency varies. Message and data rates may apply according to your mobile plan. Only provide a number that you own or are authorized to use, and let us know if your number changes.</p>
<h2>leaving and getting help</h2>
<p>To unsubscribe, reply STOP where replies are supported or follow the unsubscribe link in a message. You may receive a final message confirming your opt-out. For help, reply HELP where supported or email <a href="mailto:mb@strikeout.us">mb@strikeout.us</a>. Branded sender IDs may not accept replies; use the unsubscribe link or email us in that case.</p>
<h2>delivery</h2>
<p>Availability depends on your country, carrier, and device. Message delivery is not guaranteed, and carriers are not liable for delayed or undelivered messages. We may change, suspend, or end the program, subject to applicable law.</p>
<h2>privacy</h2>
<p>Our <a href="/sms-privacy">FORMAL SMS privacy policy</a> explains how we handle phone numbers, consent records, and other program information.</p>
<h2>contact</h2>
<p>FORMAL / Matteo Salvadei<br/><a href="mailto:mb@strikeout.us">mb@strikeout.us</a></p>
<nav aria-label="SMS policies"><Link to="/sms-privacy">privacy</Link><Link to="/sms-terms">terms</Link><Link to="/network?view=desert">back to desert</Link></nav>
</article>;
}
