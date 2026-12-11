import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { checkUsersTable, insertUser, isDuplicateRegistration, type UserData } from '../../../lib/db';
import { normalisasiTahun } from '../../../lib/pendaftaran';
import { clientIp, getRuntimeEnv, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

const MAX_LENGTH: Record<string, number> = {
  jurusan: 100, nama_lengkap: 100, nama_panggilan: 50,
  tempat_lahir: 100, tanggal_lahir: 10, jenis_kelamin: 20, agama: 20,
  nomor_hp: 20, email: 254, alamat_lengkap: 500, asal_sekolah: 150,
  alamat_sekolah: 500, nama_ayah: 100, telepon_ayah: 20, pekerjaan_ayah: 100,
  alamat_ayah: 500, nama_ibu: 100, telepon_ibu: 20, pekerjaan_ibu: 100,
  alamat_ibu: 500,
};

// Human labels for error messages; raw field names never reach the user.
const LABELS: Record<string, string> = {
  jurusan: 'Jurusan', nama_lengkap: 'Nama lengkap', nama_panggilan: 'Nama panggilan',
  tempat_lahir: 'Tempat lahir', tanggal_lahir: 'Tanggal lahir',
  jenis_kelamin: 'Jenis kelamin', agama: 'Agama', nomor_hp: 'Nomor HP',
  email: 'Email', alamat_lengkap: 'Alamat lengkap', asal_sekolah: 'Asal sekolah',
  alamat_sekolah: 'Alamat sekolah',
  nama_ayah: 'Nama ayah/wali', telepon_ayah: 'Telepon ayah/wali',
  pekerjaan_ayah: 'Pekerjaan ayah/wali', alamat_ayah: 'Alamat ayah/wali',
  nama_ibu: 'Nama ibu/wali', telepon_ibu: 'Telepon ibu/wali',
  pekerjaan_ibu: 'Pekerjaan ibu/wali', alamat_ibu: 'Alamat ibu/wali',
};

const STUDENT_FIELDS = [
  'nama_lengkap', 'nama_panggilan', 'tempat_lahir', 'tanggal_lahir',
  'jenis_kelamin', 'agama', 'nomor_hp', 'email', 'alamat_lengkap',
  'asal_sekolah', 'alamat_sekolah',
];

// At least one parent block must be complete; the other may stay fully
// empty (single parent / guardian), but a half-filled block is rejected.
const PARENT_BLOCKS = [
  { label: 'Data ayah/wali', phone: 'telepon_ayah', fields: ['nama_ayah', 'telepon_ayah', 'pekerjaan_ayah', 'alamat_ayah'] },
  { label: 'Data ibu/wali', phone: 'telepon_ibu', fields: ['nama_ibu', 'telepon_ibu', 'pekerjaan_ibu', 'alamat_ibu'] },
];

function tooLong(field: string): string {
  return `${LABELS[field]} terlalu panjang (maksimal ${MAX_LENGTH[field]} karakter)`;
}

function validate(raw: unknown, tahunPpdb: string): { data?: UserData; message?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { message: 'Data tidak valid' };
  const input = raw as Record<string, unknown>;
  // The PPDB year comes from the server settings only; any year sent by
  // the client is ignored on purpose.
  const data: Record<string, string> = { tahun_ppdb: tahunPpdb };

  for (const field of STUDENT_FIELDS) {
    const value = input[field];
    if (typeof value !== 'string' || !value.trim()) return { message: `${LABELS[field]} harus diisi` };
    if (value.trim().length > MAX_LENGTH[field]) return { message: tooLong(field) };
    data[field] = value.trim();
  }

  const jurusan = input.jurusan;
  if (jurusan === undefined || jurusan === null || jurusan === '') data.jurusan = '';
  else if (typeof jurusan !== 'string') return { message: 'Jurusan tidak valid' };
  else if (jurusan.trim().length > MAX_LENGTH.jurusan) return { message: tooLong('jurusan') };
  else data.jurusan = jurusan.trim();

  let completeBlocks = 0;
  for (const block of PARENT_BLOCKS) {
    let filled = 0;
    for (const field of block.fields) {
      const value = input[field];
      if (value === undefined || value === null) data[field] = '';
      else if (typeof value !== 'string') return { message: `${LABELS[field]} tidak valid` };
      else if (value.trim().length > MAX_LENGTH[field]) return { message: tooLong(field) };
      else data[field] = value.trim();
      if (data[field]) filled++;
    }
    if (filled === block.fields.length) completeBlocks++;
    else if (filled > 0) {
      return { message: `${block.label} belum lengkap. Lengkapi nama, telepon, pekerjaan, dan alamatnya, atau kosongkan semuanya bila memakai data orang tua/wali yang satunya.` };
    }
  }
  if (!completeBlocks) {
    return { message: 'Data orang tua/wali harus diisi: lengkapi data ayah/wali atau data ibu/wali, minimal salah satu.' };
  }

  if (!['Laki-laki', 'Perempuan'].includes(data.jenis_kelamin)) return { message: 'Jenis kelamin tidak valid' };
  if (!['Islam', 'Kristen', 'Katolik', 'Hindu', 'Buddha', 'Konghucu'].includes(data.agama)) {
    return { message: 'Agama tidak valid' };
  }

  const birth = new Date(`${data.tanggal_lahir}T00:00:00Z`);
  const age = (Date.now() - birth.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.tanggal_lahir) || Number.isNaN(birth.getTime()) ||
      birth.toISOString().slice(0, 10) !== data.tanggal_lahir || age < 10 || age > 25) {
    return { message: 'Tanggal lahir tidak valid. Usia pendaftar harus 10–25 tahun.' };
  }

  const phone = (value: string) => value.replace(/[\s().-]/g, '');
  data.nomor_hp = phone(data.nomor_hp);
  if (!/^(?:\+62|62|0)8\d{7,12}$/.test(data.nomor_hp)) {
    return { message: 'Nomor HP tidak valid. Gunakan nomor Indonesia yang aktif, contoh 081234567890.' };
  }
  // Parent phones are only checked when their block is filled in.
  for (const block of PARENT_BLOCKS) {
    if (!data[block.phone]) continue;
    data[block.phone] = phone(data[block.phone]);
    if (!/^(?:\+62|62|0)\d{8,14}$/.test(data[block.phone])) {
      return { message: `${LABELS[block.phone]} tidak valid. Gunakan nomor Indonesia yang aktif, contoh 081234567890.` };
    }
  }

  // Email is deliberately not unique: siblings often share a parent's email.
  data.email = data.email.toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email)) {
    return { message: 'Format email tidak valid, contoh nama@email.com.' };
  }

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

const DUPLICATE_MESSAGE =
  'Nama lengkap dan tanggal lahir ini sudah terdaftar untuk tahun PPDB ini. Silakan cek status pendaftaran Anda, atau hubungi admin sekolah bila data itu bukan milik Anda.';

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

    const tahunPpdb = normalisasiTahun(settings.academicYear);
    if (!tahunPpdb) {
      return jsonResponse({
        success: false,
        message: 'Tahun ajaran pendaftaran belum diatur dengan benar di sistem. Silakan hubungi admin sekolah.',
      }, 503);
    }

    let raw: unknown;
    try { raw = await request.json(); }
    catch { return jsonResponse({ success: false, message: 'Data tidak valid' }, 400); }
    const { data, message } = validate(raw, tahunPpdb);
    if (!data) return jsonResponse({ success: false, message }, 400);

    const env = getRuntimeEnv(locals);
    await checkUsersTable(env);
    if (await isDuplicateRegistration(env, data.tahun_ppdb, data.nama_lengkap, data.tanggal_lahir)) {
      return jsonResponse({ success: false, message: DUPLICATE_MESSAGE }, 409);
    }

    const result = await insertUser(env, data);
    return jsonResponse({
      success: true,
      message: 'Pendaftaran berhasil disimpan',
      data: { kode_pendaftaran: result.kode_pendaftaran, timestamp: new Date().toISOString() },
    }, 201);
  } catch (error) {
    if (error instanceof Error && /unique|constraint/i.test(error.message)) {
      return jsonResponse({ success: false, message: DUPLICATE_MESSAGE }, 409);
    }
    return jsonResponse({ success: false, message: 'Terjadi kesalahan server' }, 500);
  }
};
