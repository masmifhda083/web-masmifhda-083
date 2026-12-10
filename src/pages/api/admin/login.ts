import type { APIRoute } from 'astro';
import { createSession, verifyCredentials } from '../../../lib/auth';
import { clientIp, getRuntimeEnv, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

export const POST: APIRoute = async ({ request, cookies, locals }) => {
  if (!isSameOrigin(request)) return jsonResponse({ success: false, message: 'Forbidden' }, 403);

  try {
    const { username, password } = await request.json();
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return jsonResponse({ success: false, message: 'Username dan password wajib diisi' }, 400);
    }

    if (!rateLimit(`login:${clientIp(request)}:${username.toLowerCase()}`, 5, 15 * 60 * 1000)) {
      return jsonResponse({ success: false, message: 'Terlalu banyak percobaan login. Coba lagi nanti.' }, 429);
    }

    const env = getRuntimeEnv(locals);
    if (!(await verifyCredentials(env, username, password))) {
      return jsonResponse({ success: false, message: 'Username atau password salah' }, 401);
    }

    const sessionId = await createSession(env, username);
    if (!sessionId) return jsonResponse({ success: false, message: 'Login belum dikonfigurasi' }, 503);

    cookies.set('session_id', sessionId, {
      httpOnly: true,
      secure: import.meta.env.PROD,
      sameSite: 'strict',
      maxAge: 30 * 60,
      path: '/',
    });
    return jsonResponse({ success: true, message: 'Login berhasil' });
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
