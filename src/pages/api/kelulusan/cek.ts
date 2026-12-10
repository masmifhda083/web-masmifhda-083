import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { parseStudentData } from '../../../lib/kelulusan';
import { clientIp, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
}

export const POST: APIRoute = async ({ request }) => {
  if (!isSameOrigin(request)) return jsonResponse({ error: 'Forbidden' }, 403);
  if (!rateLimit(`kelulusan:${clientIp(request)}`, 20, 15 * 60 * 1000)) {
    return jsonResponse({ error: 'Terlalu banyak percobaan. Coba lagi nanti.' }, 429);
  }

  let nisn = '';
  let nama = '';
  try {
    const body = await request.json();
    nisn = typeof body.nisn === 'string' ? body.nisn.trim() : '';
    nama = typeof body.nama === 'string' ? body.nama.trim() : '';
  } catch {
    return jsonResponse({ error: 'Data tidak valid' }, 400);
  }

  if (!nisn || !nama) {
    return jsonResponse({ error: 'NISN dan nama lengkap harus diisi' }, 400);
  }

  const kelulusanEntry = await getEntry('kelulusan', 'data');
  const data = kelulusanEntry?.data;

  if (!data) return jsonResponse({ error: 'Data kelulusan belum dikonfigurasi' }, 500);
  if (!data.isActive) return jsonResponse({ error: 'Pengumuman kelulusan belum dibuka' }, 403);

  let students;
  try {
    students = parseStudentData(data.csvData);
  } catch {
    return jsonResponse({ error: 'Data kelulusan belum dikonfigurasi dengan benar' }, 500);
  }
  const student = students.find(
    (item) => item.nisn === nisn && normalizeName(item.name) === normalizeName(nama),
  );

  if (!student) {
    return jsonResponse({ error: 'Data tidak ditemukan. Pastikan NISN dan nama lengkap sudah benar.' }, 404);
  }

  return jsonResponse({ data: student });
};
