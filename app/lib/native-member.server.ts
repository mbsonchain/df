import {createCookie} from 'react-router';
import {
  getInvitationPhone,
  hasActiveMembership,
  redeemMembershipAtomic,
} from './collective-roster.server';
import {normalizeMemberInputPhone, smsSendingCountries} from './collective-phone';
import {shopifyRosterConfigured} from './collective-shopify-config';
import {
  readField,
  recordKey,
  writeFields,
  type Field,
} from './collective-shopify.server';
import {matchesCollectiveOrigin} from './collective-origin';
import {
  acceptablePassword,
  makePassword,
  matchesPassword,
  type PasswordRecord,
} from './native-member-password.server';
import {
  checkSmsVerification,
  startSmsVerification,
  verifySmsConfigured,
} from './twilio-verify.server';

declare global {
  interface Env {
    FORMAL_IDENTITY_PROVIDER?: string;
  }
}
type Purpose = 'claim' | 'reset';
type Session = {id: string; until: number};
type NativeAccount = {
  username: string;
  phone: string;
  userId: string;
  password: PasswordRecord;
  epoch: string;
  sessions: Session[];
};
type Challenge = {
  phone: string;
  sid: string;
  generation: string;
  purpose: Purpose;
  until: number;
  claimDigest?: string;
  usernameKey?: string;
  epoch?: string;
  used: boolean;
};
type BrowserTicket = {
  kind: 'auth' | Purpose;
  key: string;
  generation: string;
  until: number;
};
type Input = {
  intent: string;
  username?: string;
  password?: string;
  code?: string;
  phone?: string;
  claim?: string;
};
export type NativeMemberResult = {
  ok: boolean;
  step: 'verify' | 'done' | 'error';
  message?: string;
  cookie?: string;
  status: number;
};
type RateBucket = {hour: number; counts: Record<string, number>};
const hexKey = /^[0-9a-f]{64}$/;
const uuid = /^[0-9a-f-]{36}$/;
const lifetime = 7 * 86400_000;
const encoder = new TextEncoder();
const fail = (status: number, message: string): NativeMemberResult => ({
  ok: false,
  step: 'error',
  status,
  message,
});
const unavailable = () =>
  fail(503, 'Member sign-in is temporarily unavailable.');
const invalidCode = () => fail(403, 'Check your code or request a new one.');
const busy = () => fail(409, 'This request changed. Refresh and try again.');
const limited = () => fail(429, 'Too many attempts. Please try again later.');
const signedOut =
  '__Host-formal-member=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
export const nativeMemberMode = (env: Env) =>
  env.FORMAL_IDENTITY_PROVIDER === 'twilio';
function originMatches(env: Env, url: string) {
  const origin =
    import.meta.env?.VITE_FORMAL_PREVIEW === 'true'
      ? env.FORMAL_VERIFY_PREVIEW_ORIGIN
      : env.FORMAL_SITE_ORIGIN;
  return matchesCollectiveOrigin(url, origin);
}
function baseReady(env: Env, url: string) {
  return (
    nativeMemberMode(env) &&
    (env.SESSION_SECRET?.length ?? 0) >= 16 &&
    shopifyRosterConfigured(env) &&
    originMatches(env, url)
  );
}
export function nativeMemberLoginReady(
  env: Env,
  requestUrl = env.FORMAL_SITE_ORIGIN ?? '',
) {
  return baseReady(env, requestUrl);
}
export function nativeMemberReady(
  env: Env,
  requestUrl = env.FORMAL_SITE_ORIGIN ?? '',
) {
  return baseReady(env, requestUrl) && verifySmsConfigured(env, requestUrl);
}
function cookie(env: Env) {
  return createCookie('__Host-formal-member', {
    secrets: ['formal-collective/member/v1/' + env.SESSION_SECRET],
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
  });
}
async function ticket(
  env: Env,
  request: Request,
): Promise<BrowserTicket | null> {
  if (!baseReady(env, request.url)) return null;
  try {
    const value = await cookie(env).parse(request.headers.get('Cookie'));
    return value &&
      ['auth', 'claim', 'reset'].includes(value.kind) &&
      hexKey.test(value.key) &&
      uuid.test(value.generation) &&
      Number.isSafeInteger(value.until) &&
      value.until > Date.now()
      ? value
      : null;
  } catch {
    return null;
  }
}
async function issueCookie(env: Env, value: BrowserTicket) {
  return cookie(env).serialize(value, {
    maxAge: Math.max(1, Math.floor((value.until - Date.now()) / 1000)),
  });
}
export async function nativeChallengePurpose(
  request: Request,
  env: Env,
): Promise<Purpose | null> {
  const current = await ticket(env, request);
  return current?.kind === 'claim' || current?.kind === 'reset'
    ? current.kind
    : null;
}
function username(raw?: string) {
  const value = (raw || '').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,31}$/.test(value) ? value : null;
}
function validSession(account: NativeAccount | null, current: BrowserTicket) {
  return account?.sessions.some(
    (item) =>
      item.id === current.generation &&
      item.until === current.until &&
      item.until > Date.now(),
  );
}
export async function getNativeMemberAccess(
  request: Request,
  env: Env,
): Promise<'guest' | 'member' | 'denied'> {
  const current = await ticket(env, request);
  if (current?.kind !== 'auth') return 'guest';
  const account = (
    await readField<NativeAccount>(env, 'native_accounts', current.key)
  ).value;
  if (!account || !validSession(account, current)) return 'denied';
  return (await hasActiveMembership(env, account.userId, account.phone))
    ? 'member'
    : 'denied';
}

async function secretKey(env: Env, value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.SESSION_SECRET),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign'],
  );
  const digest = new Uint8Array(
    await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode('formal-member/v1/' + value),
    ),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

// Count IP and subject atomically. Fixed hash buckets bound storage even when
// anonymous visitors submit many different usernames. Never trust X-Forwarded-For.
async function reserve(
  env: Env,
  request: Request,
  stage: 'login' | 'start' | 'check',
  subject: string,
) {
  const ip = request.headers.get('oxygen-buyer-ip') || 'unknown';
  const [ipKey, subjectKey] = await Promise.all([
    secretKey(env, 'ip/' + ip),
    secretKey(env, 'subject/' + subject),
  ]);
  const limits =
    stage === 'start' ? [6, 3] : stage === 'check' ? [24, 8] : [50, 16];
  const keys = [ipKey, subjectKey];
  for (let attempt = 0; attempt < 4; attempt++) {
    const fields = await Promise.all(
      keys.map((key, i) =>
        readField<RateBucket>(
          env,
          'native_limits',
          stage + '_' + i + '_' + key.slice(0, 2),
        ),
      ),
    );
    const hour = Math.floor(Date.now() / 3600000);
    const writes: Field<unknown>[] = [];
    for (let i = 0; i < fields.length; i++) {
      const field = fields[i],
        counts = field.value?.hour === hour ? field.value.counts : {};
      const count = counts[keys[i]] ?? 0;
      if (count >= limits[i] || (!count && Object.keys(counts).length >= 256))
        return false;
      writes.push({
        ...field,
        value: {hour, counts: {...counts, [keys[i]]: count + 1}},
      });
    }
    if (await writeFields(env, writes)) return true;
  }
  return false;
}

function appendSession(account: NativeAccount, session: Session) {
  // Bound the credential record and discard expired sessions on every sign-in.
  return {
    ...account,
    sessions: [
      ...account.sessions.filter((s) => s.until > Date.now()).slice(-15),
      session,
    ],
  };
}
const newSession = (): Session => ({
  id: crypto.randomUUID(),
  until: Date.now() + lifetime,
});
async function signedIn(
  env: Env,
  accountKey: string,
  session: Session,
): Promise<NativeMemberResult> {
  return {
    ok: true,
    step: 'done',
    status: 200,
    cookie: await issueCookie(env, {
      kind: 'auth',
      key: accountKey,
      generation: session.id,
      until: session.until,
    }),
  };
}
async function login(env: Env, request: Request, input: Input) {
  const name = username(input.username),
    password = input.password ?? '';
  const invalid = () => fail(403, 'Check your username and password.');
  if (!name || !acceptablePassword(password)) return invalid();
  if (!(await reserve(env, request, 'login', name))) return limited();
  const accountKey = await recordKey(name);
  for (let attempt = 0; attempt < 2; attempt++) {
    const field = await readField<NativeAccount>(
      env,
      'native_accounts',
      accountKey,
    );
    const account = field.value;
    const matches = await matchesPassword(password, account?.password);
    if (
      !matches ||
      !account ||
      !(await hasActiveMembership(env, account.userId, account.phone))
    )
      return invalid();
    const session = newSession();
    if (
      await writeFields(env, [
        {...field, value: appendSession(account, session)},
      ])
    )
      return signedIn(env, accountKey, session);
  }
  return busy();
}
async function logout(env: Env, request: Request) {
  const current = await ticket(env, request);
  if (current?.kind === 'auth') {
    for (let attempt = 0; attempt < 4; attempt++) {
      const field = await readField<NativeAccount>(
        env,
        'native_accounts',
        current.key,
      );
      if (!field.value || !validSession(field.value, current)) break;
      if (
        await writeFields(env, [
          {
            ...field,
            value: {
              ...field.value,
              sessions: field.value.sessions.filter(
                (s) => s.id !== current.generation,
              ),
            },
          },
        ])
      )
        break;
      if (attempt === 3) return busy();
    }
  }
  return {ok: true, step: 'done' as const, status: 200, cookie: signedOut};
}

async function start(
  env: Env,
  request: Request,
  input: Input,
  purpose: Purpose,
) {
  if (!nativeMemberReady(env, request.url)) return unavailable();
  const name = username(input.username);
  const claim = input.claim ?? '';
  const supplied = normalizeMemberInputPhone(input.phone, smsSendingCountries(env));
  if (purpose === 'claim' && (!supplied || !hexKey.test(claim)))
    return fail(
      403,
      'Open your latest invitation and enter the phone number that received it.',
    );
  const subject = purpose === 'reset' ? (name ?? '/invalid-name/') : supplied!;
  if (!(await reserve(env, request, 'start', subject))) return limited();
  const usernameKey = name ? await recordKey(name) : null;
  let phone: string | null = null;
  let epoch: string | undefined;
  if (purpose === 'claim') {
    phone = await getInvitationPhone(env, claim);
    if (!phone || phone !== supplied)
      return fail(
        403,
        'Open your latest invitation and enter the phone number that received it.',
      );
  } else if (usernameKey) {
    const account = (
      await readField<NativeAccount>(env, 'native_accounts', usernameKey)
    ).value;
    if (
      account &&
      (await hasActiveMembership(env, account.userId, account.phone))
    ) {
      phone = account.phone;
      epoch = account.epoch;
    }
  }
  const key = await secretKey(env, 'challenge/' + purpose + '/' + subject);
  const generation = crypto.randomUUID(),
    until = Date.now() + 600000;
  const result: NativeMemberResult = {
    ok: true,
    step: 'verify',
    status: 200,
    cookie: await issueCookie(env, {kind: purpose, key, generation, until}),
  };
  // Unknown and revoked usernames return the same response and cookie shape.
  // No verification is sent for them and no recoverable record is allocated.
  if (!phone) return result;
  const field = await readField<Challenge>(env, 'native_challenges', key);
  const prior = field.value;
  if (prior && !prior.used && prior.until > Date.now() + 570_000) {
    const current = await ticket(env, request);
    if (
      prior.sid &&
      current?.kind === purpose &&
      current.key === key &&
      current.generation === prior.generation
    ) {
      return {...result, cookie: await issueCookie(env, current)};
    }
    return purpose === 'reset'
      ? result
      : fail(
          429,
          'A code was just requested. Wait a moment before trying again.',
        );
  }
  // Reserve before a billable POST. Concurrent requests and an inconclusive
  // response cannot cause another text during the 30-second resend interval.
  const challenge: Challenge = {
    phone,
    sid: '',
    generation,
    purpose,
    until,
    used: false,
    ...(purpose === 'claim'
      ? {claimDigest: await recordKey(claim)}
      : {usernameKey: usernameKey!, epoch}),
  };
  if (!(await writeFields(env, [{...field, value: challenge}])))
    return purpose === 'reset' ? result : busy();
  const sent = await startSmsVerification(env, request, phone);
  if (sent.status !== 'pending') {
    if (purpose === 'reset') return result;
    return sent.status === 'limited' ? limited() : unavailable();
  }
  const reserved = await readField<Challenge>(env, 'native_challenges', key);
  if (
    reserved.value?.generation !== generation ||
    !(await writeFields(env, [
      {...reserved, value: {...challenge, sid: sent.sid}},
    ]))
  ) {
    return purpose === 'reset' ? result : busy();
  }
  return result;
}

async function finish(
  env: Env,
  request: Request,
  input: Input,
  purpose: Purpose,
) {
  if (!nativeMemberReady(env, request.url)) return unavailable();
  const current = await ticket(env, request);
  if (
    !current ||
    current.kind !== purpose ||
    !/^\d{4,10}$/.test(input.code || '')
  )
    return invalidCode();
  const password = input.password || '';
  if (!acceptablePassword(password))
    return fail(400, 'Use a password of 15 to 128 characters.');
  if (!(await reserve(env, request, 'check', current.key))) return limited();
  const field = await readField<Challenge>(
    env,
    'native_challenges',
    current.key,
  );
  const row = field.value;
  if (
    !row ||
    !row.sid ||
    row.used ||
    row.purpose !== purpose ||
    row.generation !== current.generation ||
    row.until !== current.until ||
    row.until <= Date.now()
  )
    return invalidCode();
  const name = username(input.username);
  const claim = input.claim || '';
  const accountKey =
    purpose === 'claim' && name ? await recordKey(name) : row.usernameKey;
  if (!accountKey)
    return fail(
      400,
      'Use a username of 3 to 32 letters, numbers, periods, underscores or hyphens.',
    );
  const account = await readField<NativeAccount>(
    env,
    'native_accounts',
    accountKey,
  );
  if (purpose === 'claim') {
    if (
      !hexKey.test(claim) ||
      row.claimDigest !== (await recordKey(claim)) ||
      (await getInvitationPhone(env, claim)) !== row.phone
    )
      return invalidCode();
    if (account.value)
      return fail(409, 'That username is taken. Choose another.');
  } else if (
    !account.value ||
    account.value.epoch !== row.epoch ||
    account.value.phone !== row.phone ||
    !(await hasActiveMembership(env, account.value.userId, row.phone))
  )
    return invalidCode();
  const verified = await checkSmsVerification(
    env,
    request,
    row.phone,
    row.sid,
    input.code!,
  );
  if (verified !== 'approved')
    return verified === 'limited'
      ? limited()
      : verified === 'unavailable'
        ? unavailable()
        : invalidCode();
  const session = newSession();
  const userId =
    purpose === 'claim' ? 'native:' + row.claimDigest : account.value!.userId;
  const next: NativeAccount = {
    username: purpose === 'claim' ? name! : account.value!.username,
    phone: row.phone,
    userId,
    password: await makePassword(password),
    epoch: crypto.randomUUID(),
    sessions: [session],
  };
  const writes: Field<unknown>[] = [
    {...account, value: next},
    {...field, value: {...row, used: true}},
  ];
  const saved =
    purpose === 'claim'
      ? await redeemMembershipAtomic(
          env,
          {userId, phone: row.phone, invitationKey: claim},
          writes,
        )
      : await writeFields(env, writes);
  if (!saved)
    return fail(
      409,
      'The account or invitation changed. Request a fresh code.',
    );
  return signedIn(env, accountKey, session);
}

export async function nativeMemberAction(
  request: Request,
  env: Env,
  input: Input,
): Promise<NativeMemberResult> {
  if (
    request.method !== 'POST' ||
    request.headers.get('Origin') !== new URL(request.url).origin
  )
    return fail(403, 'Request rejected.');
  if (!baseReady(env, request.url)) return unavailable();
  try {
    switch (input.intent) {
      case 'login':
        return await login(env, request, input);
      case 'logout':
        return await logout(env, request);
      case 'claim-start':
        return await start(env, request, input, 'claim');
      case 'reset-start':
        return await start(env, request, input, 'reset');
      case 'claim-finish':
        return await finish(env, request, input, 'claim');
      case 'reset-finish':
        return await finish(env, request, input, 'reset');
      default:
        return fail(400, 'Unknown account action.');
    }
  } catch {
    return unavailable();
  }
}
