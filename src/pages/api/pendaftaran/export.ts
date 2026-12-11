import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { getRuntimeEnv } from '../../../lib/security';

// Auth is enforced by middleware for /api/pendaftaran/export.
// Every registration column, in form order, with Indonesian headers.
// The third item marks the 0/1 statement columns exported as Ya/Tidak.
const COLUMNS: Array<[string, string, boolean?]> = [
  ['kode_pendaftaran', 'Kode Pendaftaran'],
  ['tahun_ppdb', 'Tahun PPDB'],
  ['jurusan', 'Jurusan'],
  ['nama_lengkap', 'Nama Lengkap'],
  ['nama_panggilan', 'Nama Panggilan'],
  ['tempat_lahir', 'Tempat Lahir'],
  ['tanggal_lahir', 'Tanggal Lahir'],
  ['jenis_kelamin', 'Jenis Kelamin'],
  ['agama', 'Agama'],
  ['nomor_hp', 'Nomor HP'],
  ['email', 'Email'],
  ['alamat_lengkap', 'Alamat Lengkap'],
  ['asal_sekolah', 'Asal Sekolah'],
  ['alamat_sekolah', 'Alamat Sekolah'],
  ['nama_ayah', 'Nama Ayah/Wali'],
  ['telepon_ayah', 'Telepon Ayah/Wali'],
  ['pekerjaan_ayah', 'Pekerjaan Ayah/Wali'],
  ['alamat_ayah', 'Alamat Ayah/Wali'],
  ['nama_ibu', 'Nama Ibu/Wali'],
  ['telepon_ibu', 'Telepon Ibu/Wali'],
  ['pekerjaan_ibu', 'Pekerjaan Ibu/Wali'],
  ['alamat_ibu', 'Alamat Ibu/Wali'],
  ['pernyataan_kebenaran', 'Pernyataan Kebenaran', true],
  ['pernyataan_seleksi', 'Pernyataan Seleksi', true],
  ['pernyataan_keputusan', 'Pernyataan Keputusan', true],
  ['status', 'Status'],
  ['created_at', 'Tanggal Daftar'],
];

function csvCell(value: unknown): string {
  let text = String(value ?? '');
  // Neutralize spreadsheet formulas smuggled in through form fields.
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export const GET: APIRoute = async ({ url, locals }) => {
  const tahun = url.searchParams.get('tahun');
  const args: string[] = [];
  let whereSql = '';
  if (tahun && tahun !== 'Semua') {
    whereSql = 'WHERE tahun_ppdb = ?';
    args.push(tahun);
  }

  const result = await getDb(getRuntimeEnv(locals)).execute({
    sql: `
      SELECT ${COLUMNS.map(([name]) => name).join(', ')}
      FROM users
      ${whereSql}
      ORDER BY created_at DESC
    `,
    args,
  });

  // UTF-8 BOM so Excel on Windows reads Indonesian text correctly.
  let csv = '\uFEFF' + COLUMNS.map(([, header]) => csvCell(header)).join(',') + '\n';
  for (const row of result.rows) {
    csv += COLUMNS.map(([name, , isStatement]) =>
      csvCell(isStatement ? (Number(row[name]) === 1 ? 'Ya' : 'Tidak') : row[name]),
    ).join(',') + '\n';
  }

  const safeTahun = (tahun || 'semua').replace(/[^a-zA-Z0-9_-]+/g, '-');
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="pendaftaran_${safeTahun}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
