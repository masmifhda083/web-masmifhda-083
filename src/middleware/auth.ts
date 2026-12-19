import type { APIContext, MiddlewareNext } from 'astro';
import { verifySession } from '../lib/auth';
import { getRuntimeEnv, jsonResponse } from '../lib/security';

const PROTECTED_API = new Set([
  '/api/pendaftaran/list',
  '/api/pendaftaran/export',
  '/api/pendaftaran/update-status',
  '/api/pendaftaran/delete',
]);

function normalize(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

function postRedirect(pathname: string): string | null {
  const doubleCategory = pathname.match(/^\/posts\/([^/]+)\/\1\/([^/]+)\/?$/i);
  if (doubleCategory) return `/posts/${doubleCategory[1].toLowerCase()}/${doubleCategory[2].toLowerCase()}`;
  if (pathname.includes('/undefined')) return '/posts';

  const category = pathname.match(/^\/posts\/([^/]+)\/?$/i);
  if (category && /[A-Z]/.test(category[1])) return `/posts/${category[1].toLowerCase()}`;

  const post = pathname.match(/^\/posts\/([^/]+)\/([^/]+)\/?$/i);
  if (post && (/[A-Z]/.test(post[1]) || /[A-Z]/.test(post[2]))) {
    return `/posts/${post[1].toLowerCase()}/${post[2].toLowerCase()}`;
  }
  return null;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  'Content-Security-Policy': "frame-ancestors 'self'",
};

function withSecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function onRequest(context: APIContext, next: MiddlewareNext) {
  const pathname = context.url.pathname;
  const normalized = normalize(pathname);
  const redirectPath = postRedirect(pathname);
  if (redirectPath) return withSecurityHeaders(context.redirect(redirectPath, redirectPath === '/posts' ? 302 : 301));

  const isDashboard = normalized === '/dashboard' || normalized.startsWith('/dashboard/');
  const isLogin = normalized === '/dashboard/login';
  const needsAuth = (isDashboard && !isLogin) || PROTECTED_API.has(normalized);

  if (needsAuth) {
    const env = getRuntimeEnv(context.locals);
    const valid = await verifySession(env, context.cookies.get('session_id')?.value);
    if (!valid) {
      if (normalized.startsWith('/api/')) {
        return jsonResponse({ success: false, message: 'Unauthorized' }, 401);
      }
      return withSecurityHeaders(context.redirect('/dashboard/login', 302));
    }
  }

  const response = await next();
  const sensitive =
    isDashboard ||
    normalized.startsWith('/api/admin/') ||
    normalized.startsWith('/api/pendaftaran/') ||
    normalized.startsWith('/api/kelulusan/');
  if (!sensitive) return withSecurityHeaders(response);

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  return withSecurityHeaders(
    new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    }),
  );
}
