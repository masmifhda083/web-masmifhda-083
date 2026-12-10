import type { APIRoute } from 'astro';
import { isSameOrigin, jsonResponse } from '../../../lib/security';

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!isSameOrigin(request)) return jsonResponse({ success: false, message: 'Forbidden' }, 403);
  cookies.delete('session_id', { path: '/' });
  return jsonResponse({ success: true, message: 'Logout berhasil' });
};
