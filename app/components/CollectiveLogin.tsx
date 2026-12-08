import {ClerkFailed, ClerkLoading, ClerkProvider, SignIn, SignOutButton, UserProfile, useClerk, useUser} from '@clerk/react';
import {useNonce} from '@shopify/hydrogen';
import {createContext, useContext, useState, type ReactNode} from 'react';
import {safeCollectiveReturnPath, type CollectiveAccess} from '~/lib/collective-paths';

const IdentityAvailable = createContext(false);

export function CollectiveIdentityProvider({children, publishableKey}: {children: ReactNode; publishableKey?: string | null}) {
  const nonce = useNonce();
  if (!publishableKey) return <>{children}</>;
  return <ClerkProvider publishableKey={publishableKey} nonce={nonce} signInUrl="/network?enter=1"
    afterSignOutUrl="/network" signInFallbackRedirectUrl="/network">
    <IdentityAvailable.Provider value>{children}</IdentityAvailable.Provider>
  </ClerkProvider>;
}

function IdentityStatus() {
  return <>
    <ClerkLoading><p role="status">opening sign-in…</p></ClerkLoading>
    <ClerkFailed><p role="status">sign-in is temporarily unavailable. please try again.</p></ClerkFailed>
  </>;
}

function AccountButton() {
  const {openUserProfile} = useClerk();
  return <button type="button" onClick={() => openUserProfile()}>account settings</button>;
}

export function CollectiveAccountSettings() {
  return useContext(IdentityAvailable) ? <AccountButton/> : null;
}

export function CollectiveSignOut({returnTo = '/network', staffReturn}: {returnTo?: '/network' | '/network/activate'; staffReturn?: string}) {
  const available = useContext(IdentityAvailable);
  const destination = staffReturn ? '/network?' + new URLSearchParams({enter: '1', next: safeCollectiveReturnPath(staffReturn)}) : returnTo;
  return available ? <SignOutButton redirectUrl={destination}><button type="button">sign out</button></SignOutButton> : null;
}

export function CollectiveLogin({access, returnTo}: {access: CollectiveAccess; returnTo?: string}) {
  const available = useContext(IdentityAvailable);
  if (!available || access === 'unavailable') {
    return <p role="status">member sign-in is temporarily unavailable. please try again later.</p>;
  }
  if (access === 'denied') {
    return returnTo?.startsWith('/admin/')
      ? <div><p>this account does not have staff access. sign out to use your staff account.</p><CollectiveSignOut staffReturn={returnTo}/></div>
      : <div><p>this account does not have active collective access.</p><a href="/network/activate">finish an invitation</a>{' · '}<CollectiveSignOut/></div>;
  }
  return <><IdentityStatus/><SignIn routing="hash" forceRedirectUrl={safeCollectiveReturnPath(returnTo)}
    withSignUp={false} appearance={{elements: {footerAction: {display: 'none'}}}}/></>;
}

export function OwnerSecurity({returnTo}: {returnTo: string}) {
  const available = useContext(IdentityAvailable);
  if (!available) return <p>owner account settings are temporarily unavailable.</p>;
  return <section className="collective-owner-security" aria-labelledby="security-title">
    <h1 id="security-title">secure your owner account</h1>
    <p>Open Security in your account settings and enable two-step verification. Verify your primary email or phone, then sign in again using your second factor.</p>
    <IdentityStatus/><UserProfile routing="hash"/>
    <CollectiveSignOut staffReturn={returnTo}/>
  </section>;
}

export function CollectiveActivation({phone}: {phone?: string}) {
  const available = useContext(IdentityAvailable);
  if (!available) return <p role="status">account setup is temporarily unavailable. please try your invitation again later.</p>;
  return <><IdentityStatus/><SignIn routing="hash" initialValues={phone ? {phoneNumber: phone} : undefined}
    forceRedirectUrl="/network/activate/complete" withSignUp={false}
    appearance={{elements: {footerAction: {display: 'none'}}}}/></>;
}

// A reserved identifier can still need verification after a returning account signs in.
export function VerifyInvitedPhone() {
  const {user} = useUser();
  const phone = user?.primaryPhoneNumber;
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [message, setMessage] = useState('');
  async function sendCode() {
    if (!phone || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await phone.prepareVerification();
      setSent(true);
    } catch {setMessage('the code could not be sent. please try again.');}
    finally {setBusy(false);}
  }
  async function confirm() {
    if (!phone || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await phone.attemptVerification({code: code.trim()});
      if (result.verification.status === 'verified') window.location.assign('/network/activate/complete');
      else setMessage('check the code and try again.');
    } catch {setMessage('check the code and try again.');}
    finally {setBusy(false);}
  }
  return <div>
    <p>verify the mobile number on your account to finish your invitation.</p>
    {sent && <form onSubmit={event => {event.preventDefault(); void confirm();}}>
      <label htmlFor="phone-otp">text verification code</label>
      <input id="phone-otp" autoComplete="one-time-code" inputMode="numeric" required value={code}
        onChange={event => setCode(event.target.value)}/>
      <button type="submit" disabled={busy || !phone}>verify code</button>
    </form>}
    <button type="button" disabled={busy || !phone} onClick={() => void sendCode()}>{sent ? 'send another code' : 'text me a code'}</button>
    {message && <p role="status">{message}</p>}
  </div>;
}
