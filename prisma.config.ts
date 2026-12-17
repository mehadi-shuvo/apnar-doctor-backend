import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/',
  migrations: {
    path: 'prisma/migrations',
    seed: 'node scripts/seed-permissions.cjs',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
