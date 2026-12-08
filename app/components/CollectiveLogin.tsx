import {ClerkFailed, ClerkLoading, ClerkProvider, SignIn, SignOutButton, SignUp} from '@clerk/react';
import {useNonce} from '@shopify/hydrogen';
import {createContext, useContext, type ReactNode} from 'react';
import {safeCollectiveReturnPath, type CollectiveAccess} from '~/lib/collective-paths';

const IdentityAvailable = createContext(false);

export function CollectiveIdentityProvider({children, publishableKey}: {children: ReactNode; publishableKey?: string | null}) {
  const nonce = useNonce();
  if (!publishableKey) return <>{children}</>;
  return <ClerkProvider publishableKey={publishableKey} nonce={nonce} signInUrl="/network?enter=1"
    signUpUrl="/network/activate" afterSignOutUrl="/network" signInFallbackRedirectUrl="/network"
    signUpForceRedirectUrl="/network/activate/complete">
    <IdentityAvailable.Provider value>{children}</IdentityAvailable.Provider>
  </ClerkProvider>;
}

function IdentityStatus() {
  return <>
    <ClerkLoading><p role="status">opening sign-in…</p></ClerkLoading>
    <ClerkFailed><p role="status">sign-in is temporarily unavailable. please try again.</p></ClerkFailed>
  </>;
}

export function CollectiveSignOut() {
  const available = useContext(IdentityAvailable);
  return available ? <SignOutButton redirectUrl="/network"><button type="button">sign out</button></SignOutButton> : null;
}

export function CollectiveLogin({access, returnTo}: {access: CollectiveAccess; returnTo?: string}) {
  const available = useContext(IdentityAvailable);
  if (!available || access === 'unavailable') {
    return <p role="status">member sign-in is temporarily unavailable. please try again later.</p>;
  }
  if (access === 'denied') {
    return <div><p>this account does not have active collective access.</p>
      {returnTo === '/admin/collective' ? <a href="/admin/collective">open staff review</a> : <a href="/network/activate/complete">finish an invitation</a>}{' · '}<CollectiveSignOut/>
    </div>;
  }
  return <><IdentityStatus/><SignIn routing="hash" forceRedirectUrl={safeCollectiveReturnPath(returnTo)}
    withSignUp={false} appearance={{elements: {footerAction: {display: 'none'}}}}/></>;
}

export function CollectiveActivation({existingAccount}: {existingAccount: boolean}) {
  const available = useContext(IdentityAvailable);
  if (!available) return <p role="status">account setup is temporarily unavailable. please try your invitation again later.</p>;
  return <><IdentityStatus/>{existingAccount
    ? <SignIn routing="hash" forceRedirectUrl="/network/activate/complete" withSignUp={false}/>
    : <SignUp routing="hash" forceRedirectUrl="/network/activate/complete"/>}</>;
}
