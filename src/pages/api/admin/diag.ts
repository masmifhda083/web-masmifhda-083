import type { APIRoute } from 'astro';
import { getRuntimeEnv, jsonResponse } from '../../../lib/security';

// Temporary login diagnostic: booleans and lengths only, never secret values.
const KEYS = ['ADMIN_USERNAME', 'ADMIN_PASSWORD_HASH', 'SESSION_SECRET', 'TURSO_DATABASE_URL'] as const;

function describe(source: Record<string, string | undefined> | undefined) {
  return Object.fromEntries(
    KEYS.map((key) => {
      const value = source?.[key];
      return [key, { ada: typeof value === 'string' && value.length > 0, panjang: value?.length ?? 0 }];
    }),
  );
}

export const GET: APIRoute = ({ locals }) => {
  const runtimeEnv = (locals as any)?.runtime?.env;
  const processEnv = (globalThis as any).process?.env;
  const env = getRuntimeEnv(locals);
  const username = env.ADMIN_USERNAME ?? '';
  const hash = env.ADMIN_PASSWORD_HASH ?? '';
  const parts = hash.split('$');
  const iterations = Number(parts[1]);

  return jsonResponse({
    localsRuntimeEnvAda: Boolean(runtimeEnv),
    localsRuntimeEnv: describe(runtimeEnv),
    processEnv: describe(processEnv),
    gabungan: {
      usernameSamaDenganAdmin: username === 'admin',
      usernameTrimSamaAdmin: username.trim() === 'admin',
      hashMulaiPbkdf2: hash.startsWith('pbkdf2-sha256$'),
      hashBagian: hash ? parts.length : 0,
      hashIterasi: Number.isInteger(iterations) && iterations > 0 ? iterations : null,
      hashPanjang: hash.length,
      hashAdaSpasiAtauNewline: /\s/.test(hash),
      sessionSecretCukup: (env.SESSION_SECRET?.length ?? 0) >= 32,
    },
  });
};
