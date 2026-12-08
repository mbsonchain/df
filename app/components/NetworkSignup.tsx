import {useEffect, useRef, useState, type FormEvent} from 'react';
import {collectiveSmsConsentVersion, marketingConsentVersion, normalizeCollectivePhone, supportsCollectiveSms} from '~/lib/collective-phone';
import {LegacySmsSignup} from './LegacySmsSignup';

type SignupConfig = {applicationReady: boolean; smsCountries: string[]; legacySignup: boolean};

export function NetworkSignup({initialConfig}: {initialConfig?: SignupConfig}) {
  const [config, setConfig] = useState(initialConfig);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    if (initialConfig) return;
    const controller = new AbortController();
    fetch('/api/collective/apply', {credentials: 'same-origin', signal: controller.signal})
      .then(async r => {if (!r.ok) throw new Error(); return r.json() as Promise<SignupConfig>;})
      .then(value => {if (!controller.signal.aborted) setConfig(value);})
      .catch(() => {if (!controller.signal.aborted) setConfig({applicationReady: false, smsCountries: [], legacySignup: false});});
    return () => controller.abort();
  }, [initialConfig]);

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !config?.applicationReady) return;
    const fields = new FormData(event.currentTarget);
    const phone = normalizeCollectivePhone(fields.get('phone'));
    if (!phone || !supportsCollectiveSms(phone, config.smsCountries)) {
      setError(`enter a valid mobile number with its country code. supported countries: ${config.smsCountries.join(', ')}.`);
      return;
    }
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const result = await fetch('/api/collective/apply', {
        method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone, applicationSmsConsent: fields.has('applicationSmsConsent'), consentVersion: collectiveSmsConsentVersion,
          marketing: fields.has('marketing'), marketingConsentVersion}),
      });
      if (result.status === 204) setSaved(true);
      else setError(result.status === 429 ? 'too many attempts. try again later.' : 'your application could not be confirmed. please try again.');
    } catch {setError('your application could not be confirmed. please try again.');}
    finally {submitting.current = false; setSending(false);}
  }

  return <div className="network-signup">
    {!config ? <p role="status">opening the application…</p>
      : !config.applicationReady ? <><p role="status">collective applications are temporarily unavailable.</p>{config.legacySignup && <><p>enter your mobile phone number below and select “join” to receive recurring automated promotional texts from FORMAL. consent is optional for purchases and collective membership. message frequency varies. message and data rates may apply. reply STOP to unsubscribe or HELP for help.</p><LegacySmsSignup/></>}</>
      : saved ? <div className="collective-application-result" role="status"><p>application received. if approved, you’ll receive a private invitation by text.</p></div>
      : <form className="collective-application-form" method="post" action="/join" onSubmit={apply}>
        <label>mobile number with country code<input type="tel" name="phone" autoComplete="tel" placeholder="+1 …" maxLength={48} required/></label>
        <label className="collective-sms-check"><input type="checkbox" name="applicationSmsConsent" required/>
          text me about my FORMAL collective application, including my decision and private account setup link.</label>
        <label className="collective-sms-check"><input type="checkbox" name="marketing"/>
          also send me recurring automated promotional texts about FORMAL art, releases and events (optional).</label>
        <p>message frequency varies. message and data rates may apply. consent is optional for purchases. reply STOP to opt out or HELP for help.</p>
        <input type="hidden" name="consentVersion" value={collectiveSmsConsentVersion}/>
        <input type="hidden" name="marketingConsentVersion" value={marketingConsentVersion}/>
        <button type="submit" disabled={sending}>{sending ? 'submitting…' : 'apply'}</button>
        {error && <p role="alert">{error}</p>}
      </form>}
    {(config?.applicationReady || !config?.legacySignup) && <nav className="network-signup-policies" aria-label="SMS policies">
      <a href="/sms-privacy" target="_blank" rel="noopener noreferrer">privacy</a><a href="/sms-terms" target="_blank" rel="noopener noreferrer">SMS terms &amp; help</a>
    </nav>}
  </div>;
}
