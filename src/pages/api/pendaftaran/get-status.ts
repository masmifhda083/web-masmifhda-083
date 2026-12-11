import type { APIRoute } from 'astro';
import { getUserByKode } from '../../../lib/db';
import { normalisasiKode } from '../../../lib/pendaftaran';
import { clientIp, getRuntimeEnv, jsonResponse, rateLimit } from '../../../lib/security';

export const GET: APIRoute = async ({ request, url, locals }) => {
  if (!rateLimit(`status:${clientIp(request)}`, 20, 15 * 60 * 1000)) {
    return jsonResponse({ success: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }

  const kode = normalisasiKode(url.searchParams.get('kode') ?? '');
  if (!kode) return jsonResponse({ success: false, message: 'Kode pendaftaran diperlukan' }, 400);

  try {
    const result = await getUserByKode(getRuntimeEnv(locals), kode);
    if (!result.success) return jsonResponse({ success: false, message: 'Data tidak ditemukan' }, 404);
    return jsonResponse({ success: true, data: result.data });
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
