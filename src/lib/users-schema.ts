// Shared users table schema for runtime migration and setup-db.ts.
type SqlClient = {
  execute: (statement: string) => Promise<{ rows: Array<Record<string, unknown>> }>;
};

const COLUMNS: Record<string, string> = {
  kode_pendaftaran: "TEXT",
  tahun_ppdb: "TEXT NOT NULL DEFAULT ''",
  jurusan: "TEXT NOT NULL DEFAULT ''",
  nama_lengkap: "TEXT NOT NULL DEFAULT ''",
  nama_panggilan: "TEXT NOT NULL DEFAULT ''",
  tempat_lahir: "TEXT NOT NULL DEFAULT ''",
  tanggal_lahir: "TEXT NOT NULL DEFAULT ''",
  jenis_kelamin: "TEXT NOT NULL DEFAULT ''",
  agama: "TEXT NOT NULL DEFAULT ''",
  nomor_hp: "TEXT NOT NULL DEFAULT ''",
  email: "TEXT NOT NULL DEFAULT ''",
  alamat_lengkap: "TEXT NOT NULL DEFAULT ''",
  asal_sekolah: "TEXT NOT NULL DEFAULT ''",
  alamat_sekolah: "TEXT NOT NULL DEFAULT ''",
  nama_ayah: "TEXT NOT NULL DEFAULT ''",
  telepon_ayah: "TEXT NOT NULL DEFAULT ''",
  pekerjaan_ayah: "TEXT NOT NULL DEFAULT ''",
  alamat_ayah: "TEXT NOT NULL DEFAULT ''",
  nama_ibu: "TEXT NOT NULL DEFAULT ''",
  telepon_ibu: "TEXT NOT NULL DEFAULT ''",
  pekerjaan_ibu: "TEXT NOT NULL DEFAULT ''",
  alamat_ibu: "TEXT NOT NULL DEFAULT ''",
  pernyataan_kebenaran: "INTEGER NOT NULL DEFAULT 0",
  pernyataan_seleksi: "INTEGER NOT NULL DEFAULT 0",
  pernyataan_keputusan: "INTEGER NOT NULL DEFAULT 0",
  status: "TEXT NOT NULL DEFAULT 'pending'",
  // tahun + normalized name + birth date (see registrationDedupKey in db.ts).
  // Nullable on purpose: legacy rows keep NULL and stay outside the index.
  dedup_key: "TEXT",
  created_at: "TEXT DEFAULT CURRENT_TIMESTAMP",
  updated_at: "TEXT DEFAULT CURRENT_TIMESTAMP",
};

const INDEXES: Array<{ name: string; sql: string }> = [
  {
    name: 'kode_pendaftaran',
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS users_kode_pendaftaran_unique
   ON users(kode_pendaftaran)
   WHERE kode_pendaftaran IS NOT NULL AND kode_pendaftaran <> ''`,
  },
  {
    // Last line of defense against double submits: the duplicate check in
    // register.ts and the insert are two separate round trips to Turso, so
    // simultaneous submits (two tabs/devices, retry after a timeout) can
    // both pass the check. This index makes the second insert fail.
    name: 'dedup_key',
    sql: `CREATE UNIQUE INDEX IF NOT EXISTS users_dedup_key_unique
   ON users(dedup_key)
   WHERE dedup_key IS NOT NULL AND dedup_key <> ''`,
  },
];

export async function ensureUsersSchema(client: SqlClient) {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ${Object.entries(COLUMNS).map(([name, type]) => `${name} ${type}`).join(',\n      ')}
    )
  `);

  const existing = new Set(
    (await client.execute('PRAGMA table_info(users)')).rows.map((row) => String(row.name)),
  );
  for (const [name, type] of Object.entries(COLUMNS)) {
    if (!existing.has(name)) await client.execute(`ALTER TABLE users ADD COLUMN ${name} ${type.replace(' DEFAULT CURRENT_TIMESTAMP', '')}`);
  }

  // Email is no longer unique (siblings share a parent's email), so the
  // Fase 2 index must go wherever it still exists. Idempotent.
  await client.execute('DROP INDEX IF EXISTS users_tahun_email_unique');

  // Legacy duplicates must not crash production; setup reports these warnings.
  const warnings: string[] = [];
  for (const index of INDEXES) {
    try {
      await client.execute(index.sql);
    } catch {
      warnings.push(index.name);
    }
  }
  return { warnings };
}
