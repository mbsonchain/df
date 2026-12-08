import {useEffect, useId, useRef, useState} from 'react';
import type {FormEvent} from 'react';
import styles from '~/styles/member-access.module.css';

const accountPath = '/api/collective/account';
type Step = 'login' | 'claim-start' | 'claim-finish' | 'reset-start' | 'reset-finish';
type Result = {ok: boolean; step: 'verify' | 'done' | 'error'; message?: string; redirect?: string};

async function submitAccount(form: HTMLFormElement, signal?: AbortSignal): Promise<Result> {
  const params = new URLSearchParams();
  for (const [name, value] of new FormData(form)) if (typeof value === 'string') params.set(name, value);
  const response = await fetch(accountPath, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {Accept: 'application/json'},
    body: params,
    signal,
  });
  return (await response.json()) as Result;
}

const labels: Record<Step, string> = {
  login: 'enter',
  'claim-start': 'text me a code',
  'claim-finish': 'activate and enter',
  'reset-start': 'text me a recovery code',
  'reset-finish': 'save new password',
};

const instructions: Record<Step, string> = {
  login: '',
  'claim-start': 'you’re approved for the FORMAL collective. enter the mobile number that received your invitation.',
  'claim-finish': 'enter the code from your text, then choose the username and password you’ll use for the network.',
  'reset-start': 'enter your member username to request a recovery code by text.',
  'reset-finish': 'if your account can receive a recovery text, enter its code and choose a new password.',
};

export function NativeMemberAccount({
  initial = 'login',
  next = '/network/archive',
  notice = '',
}: {
  initial?: Step;
  next?: string;
  notice?: string;
}) {
  const [step, setStep] = useState(initial);
  const [message, setMessage] = useState(notice);
  const [pending, setPending] = useState(false);
  const request = useRef<AbortController | null>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const previousStep = useRef(initial);
  const fieldId = useId();
  const verifying = step === 'claim-finish' || step === 'reset-finish';
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (previousStep.current !== step || verifying) firstField.current?.focus();
    previousStep.current = step;
  }, [step, verifying]);
  useEffect(() => {
    if (message) feedback.current?.focus();
  }, [message]);
  function changeStep(event: React.MouseEvent<HTMLAnchorElement>, value: Step) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!pending) {
      setMessage('');
      setStep(value);
    }
  }
  const signInHref = (recover: string) => '/network?' + new URLSearchParams({enter: '1', next, recover});
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const active = new AbortController();
    request.current = active;
    setPending(true);
    setMessage('');
    try {
      const result = await submitAccount(event.currentTarget, active.signal);
      if (!result.ok) {
        setMessage(result.message ?? 'Please check your details and try again.');
        return;
      }
      if (result.step === 'done' && result.redirect) {
        window.location.replace(result.redirect);
        return;
      }
      if (result.step === 'verify') {
        setStep(step === 'claim-start' ? 'claim-finish' : 'reset-finish');
      }
    } catch {
      if (!active.signal.aborted) setMessage('Could not confirm your request. Please try again.');
    } finally {
      request.current = null;
      if (!active.signal.aborted) setPending(false);
    }
  }
  return (
    <form key={step} action={accountPath} method="post" onSubmit={event => void submit(event)}
      className={'native-member-form ' + styles.form} aria-busy={pending}>
      <input type="hidden" name="intent" value={step} />
      <input type="hidden" name="next" value={next} />
      {instructions[step] && <p className={styles.instruction} id={fieldId + '-instruction'}>{instructions[step]}</p>}
      {message && <p className={styles.feedback} role="alert" tabIndex={-1} ref={feedback}>{message}</p>}
      {step === 'claim-start' && (
        <label>
          invited mobile number
          <input type="tel" name="phone" ref={firstField} autoComplete="tel" placeholder="+1 202 555 0100"
            aria-describedby={fieldId + '-instruction'} required maxLength={32} />
        </label>
      )}
      {verifying && (
        <label>
          code from your text
          <input
            className={styles.code}
            ref={firstField}
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-describedby={fieldId + '-instruction'}
            pattern="[0-9]{4,10}"
            minLength={4}
            maxLength={10}
            required
          />
        </label>
      )}
      {(step === 'login' || step === 'claim-finish' || step === 'reset-start') && (
        <label>
          <span id={fieldId + '-username-label'}>{step === 'claim-finish' ? 'choose a username' : 'username'}</span>
          <input
            type="text"
            name="username"
            ref={!verifying ? firstField : undefined}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-labelledby={fieldId + '-username-label'}
            aria-describedby={step === 'claim-finish' ? fieldId + '-username' : step === 'reset-start' ? fieldId + '-instruction' : undefined}
            required
            minLength={3}
            maxLength={32}
          />
          {step === 'claim-finish' && (
            <small id={fieldId + '-username'}>3–32 letters, numbers, periods, underscores or hyphens. start with a letter or number.</small>
          )}
        </label>
      )}
      {(step === 'login' || verifying) && (
        <label>
          <span id={fieldId + '-password-label'}>{step === 'login' ? 'password' : 'new password'}</span>
          <input
            type="password"
            name="password"
            aria-labelledby={fieldId + '-password-label'}
            autoComplete={step === 'login' ? 'current-password' : 'new-password'}
            aria-describedby={verifying ? fieldId + '-password' : undefined}
            minLength={step === 'login' ? 1 : 15}
            maxLength={128}
            required
          />
          {verifying && <small id={fieldId + '-password'}>use 15–128 characters.</small>}
        </label>
      )}
      <div className={'native-member-actions ' + styles.actions}>
        <button type="submit" disabled={pending}>
          {pending ? 'one moment…' : labels[step]}
        </button>
        {step === 'login' && (
          <a href={signInHref('1')} aria-disabled={pending} onClick={(event) => changeStep(event, 'reset-start')}>
            forgot password?
          </a>
        )}
        {step.startsWith('reset-') && (
          <a href={signInHref('cancel')} aria-disabled={pending} onClick={(event) => changeStep(event, 'login')}>
            back to sign-in
          </a>
        )}
        {verifying && (
          <a
            href={step === 'claim-finish' ? '/network/activate?code=new' : signInHref('new')}
            aria-disabled={pending}
            onClick={(event) => changeStep(event, step === 'claim-finish' ? 'claim-start' : 'reset-start')}
          >
            request a new code
          </a>
        )}
      </div>
    </form>
  );
}

export function NativeMemberLogout() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function logout(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const result = await submitAccount(event.currentTarget);
      if (result.ok && result.redirect) {
        window.location.replace(result.redirect);
        return;
      }
      setMessage(result.message || 'Could not confirm sign-out.');
    } catch {
      setMessage('Could not confirm sign-out. Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form action={accountPath} method="post" onSubmit={event => void logout(event)}>
      <input type="hidden" name="intent" value="logout" />
      <button type="submit" disabled={busy}>
        sign out
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
