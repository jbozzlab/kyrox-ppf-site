import { defineConfig } from 'drizzle-kit'

// DIRECT_URL (session pooler or direct connection, port 5432) is preferred for schema changes;
// DATABASE_URL (transaction pooler, port 6543) is used by the running app.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.mjs',
  out: './drizzle',
  dbCredentials: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || 'postgres://localhost/kyrox' },
  strict: true,
  verbose: true
})
