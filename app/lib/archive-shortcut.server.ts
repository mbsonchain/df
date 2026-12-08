export async function matchesArchiveShortcut(secret: string, username: FormDataEntryValue | null, password: FormDataEntryValue | null) {
  if (typeof username !== 'string' || typeof password !== 'string' ||
      !username || !password || username.length > 128 || password.length > 128) return false;

  const encoder = new TextEncoder();
  const hashPair = (pair: [string, string]) => crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify(pair)));
  const [submitted, expected] = await Promise.all([hashPair([username, password]), hashPair([secret, secret])]);
  const actualBytes = new Uint8Array(submitted);
  const expectedBytes = new Uint8Array(expected);
  let difference = 0;
  for (let i = 0; i < actualBytes.length; i++) difference |= actualBytes[i] ^ expectedBytes[i];
  return difference === 0;
}
