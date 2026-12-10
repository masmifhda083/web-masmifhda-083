// setup-db.ts
import { createClient } from '@libsql/client';
import * as dotenv from 'dotenv';
import { ensureUsersSchema } from './src/lib/users-schema.ts';

dotenv.config();

async function setupDatabase() {
  const client = createClient({
    url: process.env.TURSO_DATABASE_URL || 'file:database.db',
    authToken: process.env.TURSO_AUTH_TOKEN,
  });
  try {
    const { warnings } = await ensureUsersSchema(client as never);
    if (warnings.length) {
      console.error(`Unique index gagal dibuat untuk: ${warnings.join(', ')}. Periksa data duplikat lama.`);
    }
    console.log('Setup database selesai.');
  } finally {
    client.close();
  }
}

setupDatabase().catch((error) => {
  console.error('Error setup database:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
