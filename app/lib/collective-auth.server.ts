import {createClerkClient} from '@clerk/backend';
import {parsePublishableKey} from '@clerk/shared/keys';
import type {CollectiveAccess} from './collective-paths';
import {matchesCollectiveOrigin} from './collective-origin';
import {getOwnerSessionId} from './owner-auth.server';
import {getNativeMemberAccess, nativeMemberMode} from './native-member.server';
import {hasActiveMembership} from './collective-roster.server';

declare global {
  interface Env {
    PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
    CLERK_SECRET_KEY?: string;
    FORMAL_SITE_ORIGIN?: string;
    FORMAL_OWNER_USER_ID?: string;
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

async function authenticatedUser(request: Request, env: Env) {
  const frontendOrigin = clerkFrontendOrigin(env);
  if (!env.CLERK_SECRET_KEY || !frontendOrigin || !matchesCollectiveOrigin(request.url, env.FORMAL_SITE_ORIGIN)) {
    throw new Error('Collective sign-in is unavailable.');
  }
  const origin = new URL(request.url).origin;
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
  if (user.banned || user.locked || user.deprovisioned) return 'restricted' as const;
  const verifiedIdentifier = user.primaryPhoneNumber?.verification?.status === 'verified' || user.primaryEmailAddress?.verification?.status === 'verified';
  const owner = !nativeMemberMode(env) && Boolean(env.FORMAL_OWNER_USER_ID && user.id === env.FORMAL_OWNER_USER_ID);
  // Clerk v2 signs the factor verification ages (minutes). -1 means no second factor was verified.
  const secondFactorAge = auth.sessionClaims.fva?.[1];
  const ownerReady = owner && verifiedIdentifier && user.twoFactorEnabled && typeof secondFactorAge === 'number' &&
    Number.isSafeInteger(secondFactorAge) && secondFactorAge >= 0;
  return {user, verifiedIdentifier, owner, ownerReady};
}

export async function resolveCollectiveIdentity(request: Request, env: Env): Promise<CollectiveIdentity | {unverifiedPhone: string} | 'restricted' | null> {
  const account = await authenticatedUser(request, env);
  if (!account || account === 'restricted') return account;
  if (account.owner && !account.ownerReady) return 'restricted';
  const {user} = account;
  const primary = user.primaryPhoneNumber;
  if (!primary) return 'restricted';
  if (primary.verification?.status !== 'verified') return {unverifiedPhone: primary.phoneNumber};
  return {userId: user.id, phone: primary.phoneNumber};
}

export async function getCollectiveIdentity(request: Request, env: Env): Promise<CollectiveIdentity | null> {
  const identity = await resolveCollectiveIdentity(request, env);
  return identity && identity !== 'restricted' && 'userId' in identity ? identity : null;
}

function staffResult(account: Awaited<ReturnType<typeof authenticatedUser>>, env: Env) {
  if (!account || account === 'restricted' || !account.verifiedIdentifier) return null;
  if (account.owner) return account.ownerReady ? account.user.id : null;
  const allowlist = (env.FORMAL_STAFF_USER_IDS || '').split(',').map(id => id.trim()).filter(Boolean);
  return allowlist.includes(account.user.id) ? account.user.id : null;
}

export async function getCollectiveStaffId(request: Request, env: Env) {
  const owner = await getOwnerSessionId(request, env);
  if (owner) return owner;
  if (nativeMemberMode(env) && !env.CLERK_SECRET_KEY) return null;
  return staffResult(await authenticatedUser(request, env), env);
}

export async function getCollectiveAccess(request: Request, env: Env, destination: 'archive' | 'staff' = 'archive'): Promise<CollectiveAccess> {
  try {
    if (await getOwnerSessionId(request, env)) return 'member';
    if (destination === 'archive' && nativeMemberMode(env)) {
      const native = await getNativeMemberAccess(request, env);
      if (native !== 'guest' || !env.CLERK_SECRET_KEY) return native;
    }
    if (destination === 'staff' && nativeMemberMode(env) && !env.CLERK_SECRET_KEY) return 'guest';
    const account = await authenticatedUser(request, env);
    if (!account) return 'guest';
    if (account === 'restricted') return 'denied';
    if (account.owner) return account.ownerReady ? 'member' : 'owner-security';
    // Operator access is independent of collective membership and roster configuration.
    if (destination === 'staff') return staffResult(account, env) ? 'member' : 'denied';
    const phone = account.user.primaryPhoneNumber;
    if (phone?.verification?.status !== 'verified') return 'denied';
    return await hasActiveMembership(env, account.user.id, phone.phoneNumber) ? 'member' : 'denied';
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return 'unavailable';
  }
}
