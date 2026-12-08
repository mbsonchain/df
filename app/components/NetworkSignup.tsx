import {useEffect, useRef, useState, type FormEvent} from 'react';
import {useNonce} from '@shopify/hydrogen';
import {isProductionSmsOrigin, requestCollectiveSms} from '~/lib/collective-sms';

const scriptId = 'formal-klaviyo';

function LegacySmsForm() {
  const nonce = useNonce();
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const detectForm = () => {
      if (host.querySelector('form')) setStatus('ready');
    };
    const observer = new MutationObserver(detectForm);
    observer.observe(host, {childList: true, subtree: true});
    detectForm();
    const timeout = window.setTimeout(() => {
      if (!host.querySelector('form')) setStatus('unavailable');
    }, 15000);

    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    const onError = () => setStatus('unavailable');
    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.async = true;
      script.src = 'https://static.klaviyo.com/onsite/js/R97gaz/klaviyo.js';
      if (nonce) script.nonce = nonce;
      script.addEventListener('error', onError);
      document.head.appendChild(script);
    } else {
      script.addEventListener('error', onError);
    }
    return () => {
      observer.disconnect();
      window.clearTimeout(timeout);
      script?.removeEventListener('error', onError);
    };
  }, [nonce]);

  return <div>
    <div ref={container} className="klaviyo-form-T9ERha"/>
    {status === 'loading' && <p role="status">opening text signup…</p>}
    {status === 'unavailable' && <p role="status">text signup is temporarily unavailable. please try again, or contact <a href="mailto:mb@strikeout.us">mb@strikeout.us</a>.</p>}
    <noscript><p>Please enable JavaScript to open text signup.</p></noscript>
  </div>;
}

type SignupConfig = {applicationReady: boolean; smsListId: string | null; allowLegacySms: boolean};
type SavedApplication = {email: string; smsPhone?: string};

function SmsPolicyLinks() {
  return <nav className="network-signup-policies" aria-label="SMS policies">
    <a href="/sms-privacy" target="_blank" rel="noopener noreferrer">privacy</a>
    <a href="/sms-terms" target="_blank" rel="noopener noreferrer">SMS terms</a>
  </nav>;
}

export function NetworkSignup() {
  const [config, setConfig] = useState<SignupConfig | null>(null);
  const [saved, setSaved] = useState<SavedApplication | null>(null);
  const [withSms, setWithSms] = useState(false);
  const [legacySms, setLegacySms] = useState(false);
  const [sending, setSending] = useState(false);
  const [smsResult, setSmsResult] = useState<'pending' | 'requested' | 'failed'>('pending');
  const [error, setError] = useState('');
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/collective/apply', {signal: controller.signal, credentials: 'same-origin'})
      .then(async response => {
        if (!response.ok) throw new Error('Unavailable');
        const settings = await response.json() as SignupConfig;
        if (!controller.signal.aborted) setConfig({
          ...settings, allowLegacySms: settings.allowLegacySms && isProductionSmsOrigin(window.location.href),
        });
      }).catch(() => {
        if (!controller.signal.aborted) setConfig({applicationReady: false, smsListId: null, allowLegacySms: false});
      });
    return () => controller.abort();
  }, []);

  async function sendSms(applicant: SavedApplication) {
    if (!applicant.smsPhone || !config?.smsListId) return;
    setSmsResult('pending');
    try {
      await requestCollectiveSms(applicant.email, applicant.smsPhone, config.smsListId);
      setSmsResult('requested');
    } catch { setSmsResult('failed'); }
  }

  async function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get('email') || '').trim().toLowerCase();
    const smsPhone = withSms ? String(fields.get('phone') || '').replace(/[\s()-]/g, '') : undefined;
    if (withSms && !/^\+[1-9]\d{6,14}$/.test(smsPhone ?? '')) {
      setError('include your country code, for example +1 or +39.');
      return;
    }
    submitting.current = true;
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/collective/apply', {
        method: 'POST', credentials: 'same-origin', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({email}),
      });
      if (response.status !== 204) {
        setError(response.status === 429 ? 'too many requests. please try again later.' : 'your application could not be confirmed. please try again.');
        return;
      }
      const applicant = {email, smsPhone};
      setSaved(applicant);
      await sendSms(applicant);
    } catch { setError('your application could not be confirmed. please try again.'); }
    finally { submitting.current = false; setSending(false); }
  }

  return <div className="network-signup">
    {!config && <p role="status">opening the application…</p>}
    {config && !config.applicationReady && <p>online applications are temporarily unavailable. <a href="mailto:mb@strikeout.us?subject=FORMAL%20collective%20application">apply by email</a>.</p>}
    {config?.applicationReady && !saved && <form className="collective-application-form" onSubmit={apply}>
      <label>application email<input type="email" name="email" required autoComplete="email" maxLength={254}/></label>
      <p>if approved, you’ll receive an invitation at this address.</p>
      {config.smsListId && <>
        <label className="collective-sms-check"><input type="checkbox" checked={withSms} onChange={event => setWithSms(event.currentTarget.checked)}/>send me FORMAL texts (optional)</label>
        {withSms && <>
          <label>phone with country code<input type="tel" name="phone" required autoComplete="tel" maxLength={32} placeholder="+1 …"/></label>
          <p>by applying with this option selected, you agree to recurring automated promotional texts from FORMAL. consent is optional. message frequency varies. message and data rates may apply. reply STOP to cancel and HELP for help.</p>
          <SmsPolicyLinks/>
        </>}
      </>}
      <button type="submit" disabled={sending}>{sending ? 'submitting…' : 'apply'}</button>
      {error && <p role="alert">{error}</p>}
    </form>}
    {saved && <div className="collective-application-result" role="status">
      <p>application received. if approved, your invitation will arrive by email.</p>
      {saved.smsPhone && smsResult === 'pending' && <p>requesting text signup…</p>}
      {saved.smsPhone && smsResult === 'requested' && <p>text signup requested. follow any confirmation message from FORMAL.</p>}
      {saved.smsPhone && smsResult === 'failed' && <p>text signup could not be confirmed. <button type="button" onClick={() => void sendSms(saved)}>retry text signup</button></p>}
    </div>}
    {config?.allowLegacySms && (!config.applicationReady || !config.smsListId) && <div className="collective-legacy-sms">
      {legacySms ? <><p>FORMAL SMS updates</p><LegacySmsForm/><SmsPolicyLinks/></>
        : <button type="button" onClick={() => setLegacySms(true)}>get SMS updates</button>}
    </div>}
    <noscript><p>To apply, email <a href="mailto:mb@strikeout.us">mb@strikeout.us</a>.</p></noscript>
  </div>;
}
