import {useEffect, useId, useRef, useState, type FormEvent} from 'react';
import {acceptsNorthAmericanFormat, collectiveSmsConsentVersion, marketingConsentVersion, normalizeMemberInputPhone, supportsCollectiveSms} from '~/lib/collective-phone';
import {LegacySmsSignup} from './LegacySmsSignup';

type SignupConfig = {applicationReady: boolean; smsCountries: string[]; legacySignup: boolean};

export function ApplicationReceipt() {
  const receipt = useRef<HTMLDivElement>(null);
  useEffect(() => { receipt.current?.focus({preventScroll: true}); }, []);
  return <div ref={receipt} className="application-receipt" role="status" tabIndex={-1}>
    <h2>application received</h2>
    <p>we’ll review your application. if you’re approved, we’ll text you a private link to create your account.</p>
    <a href="/network">back to the network</a>
  </div>;
}

export function NetworkSignup({initialConfig}: {initialConfig?: SignupConfig}) {
  const [config, setConfig] = useState(initialConfig);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [phoneInvalid, setPhoneInvalid] = useState(false);
  const submitting = useRef(false);
  const phoneInput = useRef<HTMLInputElement>(null);
  const errorId = useId();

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
    const phone = normalizeMemberInputPhone(fields.get('phone'), config.smsCountries);
    if (!phone || !supportsCollectiveSms(phone, config.smsCountries)) {
      setPhoneInvalid(true);
      setError(`enter a valid mobile number for ${config.smsCountries.join(' or ')}.`);
      phoneInput.current?.focus();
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

  const localFormat = acceptsNorthAmericanFormat(config?.smsCountries ?? []);
  return <div className="network-signup collective-signup">
    {!config ? <p role="status">opening the application…</p>
      : !config.applicationReady ? <><p role="status">collective applications are temporarily unavailable.</p>{config.legacySignup && <><p>enter your mobile phone number below and select “join” to receive recurring automated promotional texts from FORMAL. consent is optional for purchases and collective membership. message frequency varies. message and data rates may apply. reply STOP to unsubscribe or HELP for help.</p><LegacySmsSignup/></>}</>
      : saved ? <ApplicationReceipt/>
      : <form className="collective-application-form" method="post" action="/join" aria-busy={sending} onSubmit={event => void apply(event)}>
        <label className="application-phone-label">mobile number
          <input ref={phoneInput} type="tel" name="phone" autoComplete="tel"
            placeholder={localFormat ? '(415) 555-0123' : '+1 …'} maxLength={48}
            aria-invalid={phoneInvalid || undefined} aria-describedby={phoneInvalid ? errorId : undefined}
            onChange={() => {if (phoneInvalid) {setPhoneInvalid(false); setError('');}}} required/>
          <span className="application-phone-hint">{localFormat ? config.smsCountries.map(country => country === 'US' ? 'United States' : 'Canada').join(' / ') : 'include your country code'}</span>
        </label>
        <label className="collective-sms-check"><input type="checkbox" name="applicationSmsConsent" required/>
          text me about my FORMAL collective application, including my decision and private account setup link.</label>
        <label className="collective-sms-check"><input type="checkbox" name="marketing"/>
          also send me recurring automated promotional texts about FORMAL art, releases and events (optional).</label>
        <p className="application-disclosure">message frequency varies. message and data rates may apply. consent is optional for purchases. reply STOP to opt out or HELP for help.</p>
        <input type="hidden" name="consentVersion" value={collectiveSmsConsentVersion}/>
        <input type="hidden" name="marketingConsentVersion" value={marketingConsentVersion}/>
        {error && <p id={errorId} role="alert">{error}</p>}
        <button className="application-submit" type="submit" disabled={sending}>{sending ? 'submitting…' : 'apply'}<span aria-hidden="true">↗</span></button>
      </form>}
    {(config?.applicationReady || !config?.legacySignup) && <nav className="network-signup-policies" aria-label="SMS policies">
      <a href="/sms-privacy" target="_blank" rel="noopener noreferrer">privacy</a><a href="/sms-terms" target="_blank" rel="noopener noreferrer">SMS terms &amp; help</a>
    </nav>}
  </div>;
}
