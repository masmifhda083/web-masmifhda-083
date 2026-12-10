import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { checkUsersTable, insertUser } from '../../../lib/db';
import { clientIp, getRuntimeEnv, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

const REQUIRED_FIELDS = [
  'tahun_ppdb', 'nama_lengkap', 'nama_panggilan', 'tempat_lahir',
  'tanggal_lahir', 'jenis_kelamin', 'agama', 'nomor_hp', 'email',
  'alamat_lengkap', 'asal_sekolah', 'alamat_sekolah', 'nama_ayah',
  'telepon_ayah', 'pekerjaan_ayah', 'alamat_ayah', 'nama_ibu',
  'telepon_ibu', 'pekerjaan_ibu', 'alamat_ibu',
];

export const POST: APIRoute = async ({ request, locals }) => {
  if (!isSameOrigin(request)) return jsonResponse({ success: false, message: 'Forbidden' }, 403);
  if (!rateLimit(`register:${clientIp(request)}`, 10, 60 * 60 * 1000)) {
    return jsonResponse({ success: false, message: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }

  try {
    const settings = (await getCollection('pendaftaran'))[0]?.data?.datappdb;
    if (!settings?.registrationOpen) {
      return jsonResponse({ success: false, message: 'Pendaftaran sedang ditutup' }, 403);
    }

    const env = getRuntimeEnv(locals);
    await checkUsersTable(env);
    const data = await request.json();
    if (data.tahun_pendaftaran && !data.tahun_ppdb) data.tahun_ppdb = data.tahun_pendaftaran;
    delete data.status;

    const missingFields = REQUIRED_FIELDS.filter((field) => !data[field]);
    if (missingFields.length > 0) {
      return jsonResponse({
        success: false,
        message: `Field berikut harus diisi: ${missingFields.join(', ')}`,
      }, 400);
    }

    if (!data.pernyataan_kebenaran || !data.pernyataan_seleksi || !data.pernyataan_keputusan) {
      return jsonResponse({ success: false, message: 'Semua pernyataan harus disetujui' }, 400);
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      return jsonResponse({ success: false, message: 'Format email tidak valid' }, 400);
    }

    const result = await insertUser(env, data);
    return jsonResponse({
      success: true,
      message: 'Pendaftaran berhasil disimpan',
      data: {
        kode_pendaftaran: result.kode_pendaftaran,
        timestamp: new Date().toISOString(),
      },
    }, 201);
  } catch {
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
