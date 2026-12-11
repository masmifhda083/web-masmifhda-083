import type { RuntimeEnv } from './security';

export const SESSION_EXPIRY = 30 * 60 * 1000;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function pbkdf2(password: string, salt: BufferSource, iterations: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256,
  );
  return new Uint8Array(bits);
}

export async function verifyCredentials(env: RuntimeEnv, username: string, password: string): Promise<boolean> {
  const expectedUsername = env.ADMIN_USERNAME;
  const storedHash = env.ADMIN_PASSWORD_HASH;
  if (!expectedUsername || !storedHash || username !== expectedUsername) return false;

  const [algorithm, iterationsValue, saltValue, hashValue] = storedHash.split('$');
  const iterations = Number(iterationsValue);
  // Workers PBKDF2 deriveBits caps at 100,000 iterations, so the range is exactly that.
  if (algorithm !== 'pbkdf2-sha256' || !Number.isInteger(iterations) || iterations < 100_000 || iterations > 100_000 || !saltValue || !hashValue) {
    return false;
  }

  try {
    const actual = await pbkdf2(password, base64UrlDecode(saltValue), iterations);
    return timingSafeEqual(actual, base64UrlDecode(hashValue));
  } catch {
    return false;
  }
}

async function hmacKey(env: RuntimeEnv): Promise<CryptoKey | null> {
  const secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

export async function createSession(env: RuntimeEnv, username: string): Promise<string | null> {
  const key = await hmacKey(env);
  if (!key) return null;

  const payload = base64UrlEncode(encoder.encode(JSON.stringify({
    username,
    exp: Date.now() + SESSION_EXPIRY,
    jti: base64UrlEncode(crypto.getRandomValues(new Uint8Array(16))),
  })));
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return `${payload}.${base64UrlEncode(new Uint8Array(signature))}`;
}

export async function verifySession(env: RuntimeEnv, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [payload, signatureValue, extra] = token.split('.');
  if (!payload || !signatureValue || extra) return false;

  const key = await hmacKey(env);
  if (!key) return false;

  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      base64UrlDecode(signatureValue),
      encoder.encode(payload),
    );
    if (!valid) return false;
    const data = JSON.parse(decoder.decode(base64UrlDecode(payload)));
    return typeof data.username === 'string' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}
