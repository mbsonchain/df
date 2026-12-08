import {pbkdf2} from '@noble/hashes/pbkdf2';
import {sha256} from '@noble/hashes/sha256';

const iterations = 600_000;
const encoder = new TextEncoder();
const hashPattern = /^[0-9a-f]{64}$/;
export type PasswordRecord = {
  scheme: 'pbkdf2-sha256-v1';
  salt: string;
  hash: string;
};

export function acceptablePassword(input: string) {
  const count = Array.from(input).length;
  return count >= 15 && count <= 128;
}

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

async function derive(input: string, salt: string) {
  const bytes = encoder.encode(input);
  const saltBytes = Uint8Array.from(salt.match(/../g)!, (pair) =>
    parseInt(pair, 16),
  );
  try {
    const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, [
      'deriveBits',
    ]);
    return new Uint8Array(
      await crypto.subtle.deriveBits(
        {name: 'PBKDF2', salt: saltBytes, hash: 'SHA-256', iterations},
        key,
        256,
      ),
    );
  } catch {
    // Some workerd versions cap native PBKDF2 at 100k. Compute the identical
    // standard 600k-round verifier using the portable implementation there.
    return pbkdf2(sha256, bytes, saltBytes, {c: iterations, dkLen: 32});
  }
}

export async function makePassword(input: string): Promise<PasswordRecord> {
  if (!acceptablePassword(input)) throw new Error('Invalid password length.');
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return {
    scheme: 'pbkdf2-sha256-v1',
    salt,
    hash: hex(await derive(input, salt)),
  };
}

export async function matchesPassword(input: string, record?: PasswordRecord) {
  if (!acceptablePassword(input)) return false;
  const valid =
    record?.scheme === 'pbkdf2-sha256-v1' &&
    /^[0-9a-f]{32}$/.test(record.salt) &&
    hashPattern.test(record.hash);
  // Missing accounts still perform a full derivation with a dummy salt.
  const actual = hex(
    await derive(input, valid ? record.salt : '00'.repeat(16)),
  );
  const expected = valid ? record.hash : '00'.repeat(32);
  let difference = 0;
  for (let i = 0; i < actual.length; i++)
    difference |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return Boolean(valid && difference === 0);
}
