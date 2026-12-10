import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { clientIp, isSameOrigin, jsonResponse, rateLimit } from '../../../lib/security';

type StudentData = {
  nisn: string;
  name: string;
  status: string;
  biodata: Record<string, string>;
  grades: { subject: string; score: string }[];
};

/**
 * Parse CSV/TSV data yang di-paste dari Excel.
 * Mendukung pemisah Tab (dari Excel copy-paste) dan Koma (dari file .csv).
 * Format baris 1: Header (NISN, Nama, Status, Biodata opsional, Mata Pelajaran...)
 * Format baris 2+: Data Siswa
 */
function parseStudentData(csvData: string): StudentData[] {
  if (!csvData || !csvData.trim()) return [];

  const lines = csvData.split('\n').filter(line => line.trim() !== '');
  if (lines.length < 2) return []; // Butuh header dan minimal 1 data

  // Gunakan baris pertama sebagai header
  const separator = lines[0].includes('\t') ? '\t' : ',';
  const headers = lines[0].split(separator).map(col => col.trim());
  const lowercaseHeaders = headers.map(h => h.toLowerCase());

  // Temukan index kolom utama (fleksibel)
  const nisnIdx = lowercaseHeaders.findIndex(h => h === 'nisn' || h.includes('induk'));
  const namaIdx = lowercaseHeaders.findIndex(h => h === 'nama' || h.includes('nama lengkap'));
  const statusIdx = lowercaseHeaders.findIndex(h => h === 'status');

  // Daftar kata kunci kolom biodata yang dikenali secara otomatis
  const biodataKeys = ['tempat', 'lahir', 'ijazah', 'tanggal kelulusan', 'keahlian', 'jurusan', 'npsn', 'satuan pendidikan', 'program'];
  
  const students: StudentData[] = [];

  for (let i = 1; i < lines.length; i++) {
    const columns = lines[i].split(separator).map(col => col.trim());
    if (columns.length === 0 || (nisnIdx >= 0 && !columns[nisnIdx])) continue;

    const student: StudentData = {
      nisn: nisnIdx >= 0 ? columns[nisnIdx] : '',
      name: namaIdx >= 0 ? columns[namaIdx] : '',
      status: statusIdx >= 0 ? columns[statusIdx] : '',
      biodata: {},
      grades: []
    };

    // Klasifikasi sisa kolom
    for (let j = 0; j < headers.length; j++) {
      if (j === nisnIdx || j === namaIdx || j === statusIdx) continue;

      const headerName = headers[j];
      const lowerHeader = lowercaseHeaders[j];
      const value = columns[j] || '-';

      if (!headerName || lowerHeader.includes('link transkrip')) continue;

      const isBiodata = biodataKeys.some(key => lowerHeader.includes(key));

      if (isBiodata) {
        student.biodata[headerName] = value;
      } else {
        // Sisanya dianggap sebagai Mata Pelajaran
        student.grades.push({ subject: headerName, score: value });
      }
    }
    
    if (student.nisn) {
      students.push(student);
    }
  }

  return students;
}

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

  const students = parseStudentData(data.csvData);
  const student = students.find(
    (item) => item.nisn === nisn && normalizeName(item.name) === normalizeName(nama),
  );

  if (!student) {
    return jsonResponse({ error: 'Data tidak ditemukan. Pastikan NISN dan nama lengkap sudah benar.' }, 404);
  }

  return jsonResponse({ data: student });
};
