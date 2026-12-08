import {useEffect, useRef, useState, type FormEvent} from 'react';
import {collectiveSmsConsentVersion, normalizeCollectivePhone, supportsCollectiveSms} from '~/lib/collective-phone';
import {requestCollectiveSms} from '~/lib/collective-sms';

type SignupConfig = {applicationReady: boolean; smsListId: string | null; smsCountries: string[]};
type SavedApplication = {phone: string; promotional: boolean; eligible: boolean};

export function NetworkSignup({initialConfig}: {initialConfig?: SignupConfig}) {
  const [config, setConfig] = useState<SignupConfig | null>(initialConfig ?? null);
  const [hydrated, setHydrated] = useState(false);
  const [rawPhone, setRawPhone] = useState('');
  const [saved, setSaved] = useState<SavedApplication | null>(null);
  const [sending, setSending] = useState(false);
  const [smsResult, setSmsResult] = useState<'pending' | 'requested' | 'failed'>('pending');
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const requestingSms = useRef(false);
  const normalized = normalizeCollectivePhone(rawPhone);
  const eligible = Boolean(normalized && config?.smsListId && supportsCollectiveSms(normalized, config.smsCountries));

  useEffect(() => {
    setHydrated(true);
    if (initialConfig) return;
    const controller = new AbortController();
    void fetch('/api/collective/apply', {signal: controller.signal, credentials: 'same-origin'})
      .then(async response => {
        if (!response.ok) throw new Error('Unavailable');
        const settings = await response.json() as SignupConfig;
        if (!controller.signal.aborted) setConfig(settings);
      }).catch(() => {
        if (!controller.signal.aborted) setConfig({applicationReady: false, smsListId: null, smsCountries: []});
      });
    return () => controller.abort();
  }, [initialConfig]);

  async function sendSms(applicant: SavedApplication) {
    if (!applicant.eligible || !config?.smsListId || requestingSms.current) return;
    requestingSms.current = true;
    setSmsResult('pending');
    try {
      await requestCollectiveSms(applicant.phone, applicant.promotional, config.smsListId);
      setSmsResult('requested');
    } catch { setSmsResult('failed'); }
    finally { requestingSms.current = false; }
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !config?.applicationReady) return;
    const fields = new FormData(event.currentTarget);
    const phone = normalizeCollectivePhone(fields.get('phone'));
    if (!phone) {
      setError('enter a valid mobile number with its country code, for example +1 or +39.');
      return;
    }
    const applicationSmsConsent = fields.get('applicationSmsConsent') === 'on';
    if (!applicationSmsConsent) { setError('confirm permission for application texts to apply.'); return; }
    const applicant = {phone, eligible: Boolean(config.smsListId && supportsCollectiveSms(phone, config.smsCountries)),
      promotional: fields.get('promotional') === 'on'};
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/collective/apply', {
        method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({phone, applicationSmsConsent, consentVersion: collectiveSmsConsentVersion}),
      });
      if (response.status !== 204) {
        setError(response.status === 429 ? 'too many requests. please try again later.' : 'your application could not be confirmed. please try again.');
        return;
      }
      setSaved(applicant);
      await sendSms(applicant);
    } catch { setError('your application could not be confirmed. please try again.'); }
    finally { submitting.current = false; setSending(false); }
  }

  return <div className="network-signup">
    {!config && <p role="status">opening the application…</p>}
    {config && !config.applicationReady && <p>applications are temporarily unavailable. please check back.</p>}
    {config?.applicationReady && !saved && <form method="post" action="/api/collective/apply" className="collective-application-form" onSubmit={apply}>
      <label>mobile number with country code<input type="tel" name="phone" required autoComplete="tel"
        maxLength={48} placeholder="+1 …" value={rawPhone} onChange={event => setRawPhone(event.currentTarget.value)}/></label>
      <label className="collective-sms-check"><input type="checkbox" name="applicationSmsConsent" required/>
        send me automated texts from FORMAL about my collective application, including my decision and an account setup link if approved.</label>
      {config.smsListId && (!normalized || eligible) && <label className="collective-sms-check"><input type="checkbox" name="promotional"/>
        also send me recurring promotional texts from FORMAL about art, releases and events (optional).</label>}
      {normalized && !eligible && <p role="status">we can save your application. text delivery to this number is currently unavailable.</p>}
      <p>message frequency varies. message and data rates may apply. consent is optional for purchases.
        use the unsubscribe link to stop texts, or reply STOP or HELP where replies are supported.</p>
      <button type="submit" disabled={sending || !hydrated}>{sending ? 'submitting…' : 'apply'}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
    {saved && <div className="collective-application-result" role="status">
      <p>application received for review.</p>
      {!saved.eligible && <p>text delivery to this number is currently unavailable. you can return here with the same number to request texts when service opens.</p>}
      {saved.eligible && smsResult === 'pending' && <p>requesting text signup…</p>}
      {saved.eligible && smsResult === 'requested' && <p>text signup requested. follow any confirmation message from FORMAL.
        if approved, your account setup link will be sent by text when delivery is available.</p>}
      {saved.eligible && smsResult === 'failed' && <p>your text signup could not be confirmed. <button type="button" onClick={() => void sendSms(saved)}>retry text signup</button></p>}
    </div>}
    <nav className="network-signup-policies" aria-label="SMS policies">
      <a href="/sms-privacy" target="_blank" rel="noopener noreferrer">privacy</a>
      <a href="/sms-terms" target="_blank" rel="noopener noreferrer">SMS terms &amp; help</a>
    </nav>
    <noscript><p>enable JavaScript to apply with your mobile number.</p></noscript>
  </div>;
}
