import {useEffect, useRef, useState} from 'react';
import type {FormEvent} from 'react';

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
  'claim-finish': 'activate account',
  'reset-start': 'text me a recovery code',
  'reset-finish': 'save new password',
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
  const codeField = useRef<HTMLInputElement>(null);
  const verifying = step === 'claim-finish' || step === 'reset-finish';
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (verifying) codeField.current?.focus();
  }, [verifying]);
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
        setMessage(
          step === 'reset-start'
            ? 'If that account can receive a recovery text, enter the code below.'
            : 'Enter the code sent to your invited phone.',
        );
      }
    } catch {
      if (!active.signal.aborted) setMessage('Could not confirm your request. Please try again.');
    } finally {
      request.current = null;
      if (!active.signal.aborted) setPending(false);
    }
  }
  return (
    <form key={step} action={accountPath} method="post" onSubmit={submit} className="native-member-form">
      <input type="hidden" name="intent" value={step} />
      <input type="hidden" name="next" value={next} />
      {step === 'claim-start' && (
        <label>
          invited mobile number
          <input type="tel" name="phone" autoComplete="tel" placeholder="+1 202 555 0100" required maxLength={32} />
        </label>
      )}
      {verifying && (
        <label>
          text verification code
          <input
            ref={codeField}
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{4,10}"
            minLength={4}
            maxLength={10}
            required
          />
        </label>
      )}
      {(step === 'login' || step === 'claim-finish' || step === 'reset-start') && (
        <label>
          {step === 'claim-finish' ? 'choose a username' : 'username'}
          <input
            type="text"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            minLength={3}
            maxLength={32}
          />
          {step === 'claim-finish' && (
            <small>3–32 letters, numbers, periods, underscores or hyphens. Start with a letter or number.</small>
          )}
        </label>
      )}
      {(step === 'login' || verifying) && (
        <label>
          {step === 'login' ? 'password' : 'new password'}
          <input
            type="password"
            name="password"
            autoComplete={step === 'login' ? 'current-password' : 'new-password'}
            minLength={step === 'login' ? 1 : 15}
            maxLength={128}
            required
          />
          {verifying && <small>Use at least 15 characters.</small>}
        </label>
      )}
      {message && <p role="status">{message}</p>}
      <div className="native-member-actions">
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
    <form action={accountPath} method="post" onSubmit={logout}>
      <input type="hidden" name="intent" value="logout" />
      <button type="submit" disabled={busy}>
        sign out
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
