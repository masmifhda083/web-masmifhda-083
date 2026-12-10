import type { APIRoute } from 'astro';
import { deleteUser } from '../../../lib/db';
import { getRuntimeEnv, isSameOrigin, jsonResponse } from '../../../lib/security';

export const DELETE: APIRoute = async ({ request, locals }) => {
  if (!isSameOrigin(request)) return jsonResponse({ success: false, message: 'Forbidden' }, 403);

  try {
    const { id } = await request.json();
    if (!Number.isInteger(id) || id <= 0) {
      return jsonResponse({ success: false, message: 'ID tidak valid' }, 400);
    }

    const result = await deleteUser(getRuntimeEnv(locals), id);
    if (!result.success) return jsonResponse({ success: false, message: 'Data tidak ditemukan' }, 404);
    return jsonResponse({ success: true, message: 'Data berhasil dihapus' });
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
