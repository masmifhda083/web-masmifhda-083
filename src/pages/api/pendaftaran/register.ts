import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { checkUsersTable, getUserByEmailYear, insertUser, type UserData } from '../../../lib/db';
import { clientIp, getRuntimeEnv, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

const MAX_LENGTH: Record<string, number> = {
  tahun_ppdb: 9, jurusan: 100, nama_lengkap: 100, nama_panggilan: 50,
  tempat_lahir: 100, tanggal_lahir: 10, jenis_kelamin: 20, agama: 20,
  nomor_hp: 20, email: 254, alamat_lengkap: 500, asal_sekolah: 150,
  alamat_sekolah: 500, nama_ayah: 100, telepon_ayah: 20, pekerjaan_ayah: 100,
  alamat_ayah: 500, nama_ibu: 100, telepon_ibu: 20, pekerjaan_ibu: 100,
  alamat_ibu: 500,
};
const REQUIRED_FIELDS = Object.keys(MAX_LENGTH).filter((field) => field !== 'jurusan');

function validate(raw: unknown): { data?: UserData; message?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { message: 'Data tidak valid' };
  const input = raw as Record<string, unknown>;
  const data: Record<string, string> = {};

  for (const field of [...REQUIRED_FIELDS, 'jurusan']) {
    const value = field === 'tahun_ppdb' ? input.tahun_ppdb ?? input.tahun_pendaftaran : input[field];
    if (value === undefined && field === 'jurusan') data[field] = '';
    else if (typeof value !== 'string' || !value.trim()) return { message: `Field ${field} harus diisi` };
    else if (value.trim().length > MAX_LENGTH[field]) return { message: `Field ${field} terlalu panjang` };
    else data[field] = value.trim();
  }

  const year = data.tahun_ppdb.match(/^(20\d{2})\/(20\d{2})$/);
  if (!year || Number(year[2]) !== Number(year[1]) + 1) return { message: 'Tahun PPDB tidak valid' };
  if (!['Laki-laki', 'Perempuan'].includes(data.jenis_kelamin)) return { message: 'Jenis kelamin tidak valid' };
  if (!['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'].includes(data.agama)) {
    return { message: 'Agama tidak valid' };
  }

  const birth = new Date(`${data.tanggal_lahir}T00:00:00Z`);
  const age = (Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.tanggal_lahir) || Number.isNaN(birth.getTime()) ||
      birth.toISOString().slice(0, 10) !== data.tanggal_lahir || age < 10 || age > 25) {
    return { message: 'Tanggal lahir tidak valid' };
  }

  const phone = (value: string) => value.replace(/[\s().-]/g, '');
  data.nomor_hp = phone(data.nomor_hp);
  data.telepon_ayah = phone(data.telepon_ayah);
  data.telepon_ibu = phone(data.telepon_ibu);
  if (!/^(?:\+62|62|0)8\d{7,12}$/.test(data.nomor_hp)) return { message: 'Nomor HP tidak valid' };
  if (!/^(?:\+62|62|0)\d{8,14}$/.test(data.telepon_ayah)) return { message: 'Telepon ayah tidak valid' };
  if (!/^(?:\+62|62|0)\d{8,14}$/.test(data.telepon_ibu)) return { message: 'Telepon ibu tidak valid' };

  data.email = data.email.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) return { message: 'Format email tidak valid' };

  const statements = ['pernyataan_kebenaran', 'pernyataan_seleksi', 'pernyataan_keputusan'] as const;
  const accepted = statements.map((field) => input[field] === true || input[field] === 'on' || input[field] === 'true');
  if (accepted.some((value) => !value)) return { message: 'Semua pernyataan harus disetujui' };

  return {
    data: {
      ...data,
      pernyataan_kebenaran: accepted[0],
      pernyataan_seleksi: accepted[1],
      pernyataan_keputusan: accepted[2],
    } as UserData,
  };
}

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

    let raw: unknown;
    try { raw = await request.json(); }
    catch { return jsonResponse({ success: false, message: 'Data tidak valid' }, 400); }
    const { data, message } = validate(raw);
    if (!data) return jsonResponse({ success: false, message }, 400);

    const env = getRuntimeEnv(locals);
    await checkUsersTable(env);
    if (await getUserByEmailYear(env, data.tahun_ppdb, data.email)) {
      return jsonResponse({ success: false, message: 'Email sudah terdaftar untuk tahun PPDB ini' }, 409);
    }

    const result = await insertUser(env, data);
    return jsonResponse({
      success: true,
      message: 'Pendaftaran berhasil disimpan',
      data: { kode_pendaftaran: result.kode_pendaftaran, timestamp: new Date().toISOString() },
    }, 201);
  } catch (error) {
    if (error instanceof Error && /unique|constraint/i.test(error.message)) {
      return jsonResponse({ success: false, message: 'Email sudah terdaftar untuk tahun PPDB ini' }, 409);
    }
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
