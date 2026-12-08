import {createClerkClient} from '@clerk/backend';
import {parsePublishableKey} from '@clerk/shared/keys';
import type {CollectiveAccess} from './collective-paths';
import {hasActiveMembership} from './collective-roster.server';

declare global {
  interface Env {
    PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
    CLERK_SECRET_KEY?: string;
    FORMAL_SITE_ORIGIN?: string;
  }
}

export function clerkFrontendOrigin(env: Env) {
  const host = parsePublishableKey(env.PUBLIC_CLERK_PUBLISHABLE_KEY)?.frontendApi;
  return host && /^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host) ? `https://${host}` : null;
}

export type CollectiveIdentity = {userId: string; phone: string};

function clerkClient(env: Env) {
  if (!env.CLERK_SECRET_KEY || !clerkFrontendOrigin(env)) throw new Error('Collective sign-in is unavailable.');
  return createClerkClient({secretKey: env.CLERK_SECRET_KEY, publishableKey: env.PUBLIC_CLERK_PUBLISHABLE_KEY});
}

// Called only after a currently invited applicant has supplied their matching phone.
// An existing account keeps its own credentials. Clerk reserves a new phone without
// verifying it, so a separate SMS code is needed before membership can be activated.
export async function prepareInvitedPhone(env: Env, phone: string) {
  const {users} = clerkClient(env);
  const find = async () => await users.getCount({phoneNumber: [phone]}) > 0;
  if (await find()) return;
  try {
    await users.createUser({phoneNumber: [phone], phoneNumberIdentificationStatus: ['reserved'], skipPasswordRequirement: true});
  } catch (error) {
    // Concurrent submissions can race to reserve the same unique phone.
    if (!await find()) throw error;
  }
}

export async function resolveCollectiveIdentity(request: Request, env: Env): Promise<CollectiveIdentity | {unverifiedPhone: string} | 'restricted' | null> {
  const origin = new URL(env.FORMAL_SITE_ORIGIN || 'https://desertformal.com').origin;
  const frontendOrigin = clerkFrontendOrigin(env);
  if (!env.CLERK_SECRET_KEY || !frontendOrigin || new URL(request.url).origin !== origin) {
    throw new Error('Collective sign-in is unavailable.');
  }
  const client = clerkClient(env);
  const state = await client.authenticateRequest(request, {
    authorizedParties: [origin],
    acceptsToken: 'session_token',
  });
  const headers = new Headers(state.headers);
  const redirectUrl = headers.get('Location');
  if (redirectUrl || headers.has('Set-Cookie')) {
    // The provider can return fresh cookies after a handshake in addition to an explicit redirect.
    // Forward every cookie, then verify the clean request using those cookies.
    const back = new URL(request.url);
    back.searchParams.delete('__clerk_handshake');
    back.searchParams.delete('__clerk_handshake_nonce');
    back.searchParams.delete('__clerk_help');
    const destination = redirectUrl ? new URL(redirectUrl, origin) : back;
    if (destination.origin !== origin && destination.origin !== frontendOrigin) {
      throw new Error('Unrecognized sign-in return address.');
    }
    headers.set('Location', destination.href);
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Referrer-Policy', 'no-referrer');
    throw new Response(null, {status: 303, headers});
  }
  if (state.status !== 'signed-in') return null;
  const auth = state.toAuth();
  if (!auth.userId || auth.actor || auth.sessionClaims.azp !== origin) return null;
  const user = await client.users.getUser(auth.userId);
  const primary = user.primaryPhoneNumber;
  if (!primary || user.banned || user.locked || user.deprovisioned) return 'restricted';
  if (primary.verification?.status !== 'verified') return {unverifiedPhone: primary.phoneNumber};
  return {userId: user.id, phone: primary.phoneNumber};
}

export async function getCollectiveIdentity(request: Request, env: Env): Promise<CollectiveIdentity | null> {
  const identity = await resolveCollectiveIdentity(request, env);
  return identity && identity !== 'restricted' && 'userId' in identity ? identity : null;
}

export async function getCollectiveAccess(request: Request, env: Env): Promise<CollectiveAccess> {
  try {
    const identity = await resolveCollectiveIdentity(request, env);
    if (!identity) return 'guest';
    if (identity === 'restricted' || 'unverifiedPhone' in identity) return 'denied';
    return await hasActiveMembership(env, identity.userId, identity.phone) ? 'member' : 'denied';
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return 'unavailable';
  }
}
