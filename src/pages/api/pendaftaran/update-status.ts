import type { APIRoute } from 'astro';
import { updateUserStatus } from '../../../lib/db';
import { getRuntimeEnv, isSameOrigin, jsonResponse } from '../../../lib/security';

const VALID_STATUSES = new Set(['pending', 'review', 'approved', 'rejected']);

export const POST: APIRoute = async ({ request, locals }) => {
  if (!isSameOrigin(request)) return jsonResponse({ success: false, message: 'Forbidden' }, 403);

  try {
    const { id, status } = await request.json();
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ success: false, message: 'ID tidak valid' }, 400);
    }
    if (typeof status !== 'string' || !VALID_STATUSES.has(status)) {
      return jsonResponse({ success: false, message: 'Status tidak valid' }, 400);
    }

    const result = await updateUserStatus(getRuntimeEnv(locals), id, status);
    if (!result.success) return jsonResponse({ success: false, message: 'Data tidak ditemukan' }, 404);
    return jsonResponse({ success: true, message: 'Status berhasil diperbarui' });
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
