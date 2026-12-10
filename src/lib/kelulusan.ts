export type StudentData = {
  nisn: string;
  name: string;
  status: string;
  biodata: Record<string, string>;
  grades: { subject: string; score: string }[];
};

function detectSeparator(text: string): string {
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === '\t') return '\t';
    if (!quoted && (char === '\n' || char === '\r')) break;
  }
  return ',';
}

function parseDelimited(text: string, separator: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.trim() === '') {
      field = '';
      quoted = true;
    } else if (char === separator) {
      row.push(field.trim());
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field.trim());
      field = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else field += char;
  }
  row.push(field.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function parseStudentData(csvData: string): StudentData[] {
  if (!csvData?.trim()) return [];
  const rows = parseDelimited(csvData, detectSeparator(csvData));
  if (rows.length < 2) return [];

  const headers = rows[0];
  const lower = headers.map((header) => header.toLowerCase());
  const nisnIdx = lower.findIndex((h) => h === 'nisn' || h.includes('induk'));
  const namaIdx = lower.findIndex((h) => h === 'nama' || h.includes('nama lengkap'));
  const statusIdx = lower.findIndex((h) => h === 'status');
  if (nisnIdx < 0 || namaIdx < 0 || statusIdx < 0) throw new Error('Invalid kelulusan headers');

  const biodataKeys = ['tempat', 'lahir', 'ijazah', 'tanggal kelulusan', 'keahlian', 'jurusan', 'npsn', 'satuan pendidikan', 'program'];
  const students: StudentData[] = [];
  const seen = new Set<string>();

  for (const columns of rows.slice(1)) {
    const nisn = columns[nisnIdx] || '';
    if (!nisn) continue;
    if (seen.has(nisn)) throw new Error('Duplicate NISN');
    seen.add(nisn);

    const student: StudentData = {
      nisn,
      name: columns[namaIdx] || '',
      status: columns[statusIdx] || '',
      biodata: {},
      grades: [],
    };
    headers.forEach((header, index) => {
      if ([nisnIdx, namaIdx, statusIdx].includes(index) || !header || lower[index].includes('link transkrip')) return;
      const value = columns[index] || '-';
      if (biodataKeys.some((key) => lower[index].includes(key))) student.biodata[header] = value;
      else student.grades.push({ subject: header, score: value });
    });
    students.push(student);
  }
  return students;
}
