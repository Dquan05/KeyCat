import { defineConfig } from 'prisma/config';
import { loadApiEnv } from './src/config/env-files';

loadApiEnv();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  ...(process.env.DATABASE_URL
    ? { datasource: { url: process.env.DATABASE_URL } }
    : {}),
});
