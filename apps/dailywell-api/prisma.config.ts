import 'dotenv/config';
import { resolve } from 'node:path';
import { defineConfig, env } from 'prisma/config';

const databaseUrl = new URL(env('DATABASE_URL'));
if (process.env.DB_CA_CERT_PATH) {
  databaseUrl.searchParams.set('sslmode', 'verify-full');
  databaseUrl.searchParams.set('sslrootcert', resolve(process.env.DB_CA_CERT_PATH));
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: databaseUrl.toString() },
});