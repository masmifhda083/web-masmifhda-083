import { createClient } from '@libsql/client';
import type { RuntimeEnv } from './security';
import { ensureUsersSchema } from './users-schema';

export function getDb(env: RuntimeEnv) {
  const url = env.TURSO_DATABASE_URL || (import.meta.env.DEV ? 'file:database.db' : undefined);
  if (!url) throw new Error('Database belum dikonfigurasi');
  return createClient({ url, authToken: env.TURSO_AUTH_TOKEN });
}

export interface UserData {
  tahun_ppdb: string;
  jurusan?: string;
  nama_lengkap: string;
  nama_panggilan: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  jenis_kelamin: string;
  agama: string;
  nomor_hp: string;
  email: string;
  alamat_lengkap: string;
  asal_sekolah: string;
  alamat_sekolah: string;
  nama_ayah: string;
  telepon_ayah: string;
  pekerjaan_ayah: string;
  alamat_ayah: string;
  nama_ibu: string;
  telepon_ibu: string;
  pekerjaan_ibu: string;
  alamat_ibu: string;
  pernyataan_kebenaran: boolean;
  pernyataan_seleksi: boolean;
  pernyataan_keputusan: boolean;
}

export async function checkUsersTable(env: RuntimeEnv) {
  const { warnings } = await ensureUsersSchema(getDb(env) as never);
  if (warnings.length) console.error('Users unique index unavailable:', warnings.join(', '));
  return { exists: true, warnings };
}

function generateKodePendaftaran(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
  return `SPMB-${suffix}`;
}

// One normalization for both the duplicate check and the dedup_key, so the
// friendly 409 and the unique index can never disagree about what counts
// as the same name.
function normalizeName(value: unknown): string {
  return String(value ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// JSON keeps the parts unambiguous whatever the name contains.
export function registrationDedupKey(tahun: string, namaLengkap: string, tanggalLahir: string): string {
  return JSON.stringify([tahun, normalizeName(namaLengkap), tanggalLahir]);
}

export async function insertUser(env: RuntimeEnv, userData: UserData) {
  const now = new Date().toISOString();
  const kodePendaftaran = generateKodePendaftaran();
  const result = await getDb(env).execute({
    sql: `
      INSERT INTO users (
        kode_pendaftaran, tahun_ppdb, jurusan, nama_lengkap, nama_panggilan,
        tempat_lahir, tanggal_lahir, jenis_kelamin, agama, nomor_hp, email,
        alamat_lengkap, asal_sekolah, alamat_sekolah, nama_ayah, telepon_ayah,
        pekerjaan_ayah, alamat_ayah, nama_ibu, telepon_ibu, pekerjaan_ibu,
        alamat_ibu, pernyataan_kebenaran, pernyataan_seleksi,
        pernyataan_keputusan, status, dedup_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    args: [
      kodePendaftaran,
      userData.tahun_ppdb,
      userData.jurusan || '',
      userData.nama_lengkap,
      userData.nama_panggilan,
      userData.tempat_lahir,
      userData.tanggal_lahir,
      userData.jenis_kelamin,
      userData.agama,
      userData.nomor_hp,
      userData.email,
      userData.alamat_lengkap,
      userData.asal_sekolah,
      userData.alamat_sekolah,
      userData.nama_ayah,
      userData.telepon_ayah,
      userData.pekerjaan_ayah,
      userData.alamat_ayah,
      userData.nama_ibu,
      userData.telepon_ibu,
      userData.pekerjaan_ibu,
      userData.alamat_ibu,
      userData.pernyataan_kebenaran ? 1 : 0,
      userData.pernyataan_seleksi ? 1 : 0,
      userData.pernyataan_keputusan ? 1 : 0,
      'pending',
      registrationDedupKey(userData.tahun_ppdb, userData.nama_lengkap, userData.tanggal_lahir),
      now,
      now,
    ],
  });

  return {
    success: true,
    id: Number(result.lastInsertRowid),
    kode_pendaftaran: kodePendaftaran,
  };
}

export async function getUserById(env: RuntimeEnv, id: number) {
  const result = await getDb(env).execute({
    sql: 'SELECT * FROM users WHERE id = ?',
    args: [id],
  });
  if (result.rows.length === 0) return { success: false, message: 'Data tidak ditemukan' };
  return { success: true, data: result.rows[0] };
}

export async function updateUserStatus(env: RuntimeEnv, id: number, status: string) {
  const result = await getDb(env).execute({
    sql: 'UPDATE users SET status = ?, updated_at = ? WHERE id = ?',
    args: [status, new Date().toISOString(), id],
  });
  return { success: result.rowsAffected > 0 };
}

export async function deleteUser(env: RuntimeEnv, id: number) {
  const result = await getDb(env).execute({
    sql: 'DELETE FROM users WHERE id = ?',
    args: [id],
  });
  return { success: result.rowsAffected > 0 };
}

export async function getUserByKode(env: RuntimeEnv, kode: string) {
  const result = await getDb(env).execute({
    sql: `
      SELECT kode_pendaftaran, tahun_ppdb, nama_lengkap, status, created_at
      FROM users
      WHERE kode_pendaftaran = ?
      LIMIT 1
    `,
    args: [kode],
  });
  if (result.rows.length === 0) return { success: false };
  return { success: true, data: result.rows[0] };
}

export async function getAllUsers(env: RuntimeEnv) {
  const result = await getDb(env).execute(`
    SELECT id, kode_pendaftaran, tahun_ppdb, nama_lengkap, nama_panggilan,
           email, nomor_hp, status, created_at
    FROM users
    ORDER BY created_at DESC
  `);
  return { success: true, data: result.rows };
}

// Duplicate = same normalized full name + birth date in the same PPDB year.
// Email is not unique (siblings share a parent's email). Name comparison
// happens in JS because SQLite cannot collapse repeated inner spaces;
// year + birth date already narrows the candidates to a handful.
export async function isDuplicateRegistration(
  env: RuntimeEnv,
  tahun: string,
  namaLengkap: string,
  tanggalLahir: string,
) {
  const result = await getDb(env).execute({
    sql: 'SELECT nama_lengkap FROM users WHERE tahun_ppdb = ? AND tanggal_lahir = ?',
    args: [tahun, tanggalLahir],
  });
  return result.rows.some((row) => normalizeName(row.nama_lengkap) === normalizeName(namaLengkap));
}
