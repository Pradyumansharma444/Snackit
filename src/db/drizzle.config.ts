import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { connectionOptions } from './connection.ts';

const dbCredentials = connectionOptions(process.env, true);
if (!dbCredentials.database || !dbCredentials.user || !dbCredentials.password) {
  throw new Error('Missing PostgreSQL migration configuration.');
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: false,
  strict: true,
});
