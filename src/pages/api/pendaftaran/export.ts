import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { getRuntimeEnv } from '../../../lib/security';

function csvCell(value: unknown): string {
  let text = String(value ?? '');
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
      SELECT kode_pendaftaran, tahun_ppdb, nama_lengkap, nama_panggilan,
             email, nomor_hp, status, created_at
      FROM users
      ${whereSql}
      ORDER BY created_at DESC
    `,
    args,
  });

  let csv = 'Kode,Tahun,Nama Lengkap,Nama Panggilan,Email,HP,Status,Tanggal\n';
  for (const row of result.rows) {
    csv += [
      row.kode_pendaftaran,
      row.tahun_ppdb,
      row.nama_lengkap,
      row.nama_panggilan,
      row.email,
      row.nomor_hp,
      row.status,
      row.created_at,
    ].map(csvCell).join(',') + '\n';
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
