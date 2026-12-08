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

export type CollectiveIdentity = {userId: string; email: string; invitationKey: string | null};

export async function getCollectiveIdentity(request: Request, env: Env): Promise<CollectiveIdentity | null> {
  const origin = new URL(env.FORMAL_SITE_ORIGIN || 'https://desertformal.com').origin;
  if (!env.CLERK_SECRET_KEY || !clerkFrontendOrigin(env) || new URL(request.url).origin !== origin) {
    throw new Error('Collective sign-in is unavailable.');
  }
  const client = createClerkClient({secretKey: env.CLERK_SECRET_KEY, publishableKey: env.PUBLIC_CLERK_PUBLISHABLE_KEY});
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
    headers.set('Location', redirectUrl || back.toString());
    headers.set('Cache-Control', 'private, no-store');
    headers.set('Referrer-Policy', 'no-referrer');
    throw new Response(null, {status: 303, headers});
  }
  if (state.status !== 'signed-in') return null;
  const auth = state.toAuth();
  if (!auth.userId || auth.actor || auth.sessionClaims.azp !== origin) return null;
  const user = await client.users.getUser(auth.userId);
  const primary = user.primaryEmailAddress;
  if (!primary || primary.verification?.status !== 'verified' || user.banned || user.locked || user.deprovisioned) return null;
  const key = user.publicMetadata.formalInvitationKey;
  return {userId: user.id, email: primary.emailAddress, invitationKey: typeof key === 'string' ? key : null};
}

export async function getCollectiveAccess(request: Request, env: Env): Promise<CollectiveAccess> {
  try {
    const identity = await getCollectiveIdentity(request, env);
    if (!identity) return 'guest';
    return await hasActiveMembership(env, identity.userId) ? 'member' : 'denied';
  } catch (error) {
    if (error instanceof Response && error.headers.has('Location')) throw error;
    return 'unavailable';
  }
}
