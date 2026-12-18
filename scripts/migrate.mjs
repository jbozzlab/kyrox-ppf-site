// Apply Drizzle migrations, then the Supabase-specific SQL (RLS, storage bucket, cron jobs).
//   npm run db:migrate
// Uses DIRECT_URL (session pooler / direct connection, port 5432) when set, otherwise DATABASE_URL.
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import postgres from 'postgres'
import { closeDb, connectDb, runMigrations } from '../src/db/client.mjs'

const url = process.env.DIRECT_URL || process.env.DATABASE_URL
if (!url) { console.error('Set DATABASE_URL (and preferably DIRECT_URL) in .env first.'); process.exit(1) }

console.log('Applying Drizzle migrations...')
await connectDb(url)
await runMigrations()
await closeDb()

if (!url.startsWith('pglite://') && process.env.SKIP_SUPABASE_SETUP !== '1') {
  console.log('Applying supabase/setup.sql (RLS, storage, cron)...')
  const sqlText = await readFile(fileURLToPath(new URL('../supabase/setup.sql', import.meta.url)), 'utf8')
  const client = postgres(url, { max: 1, prepare: false, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : 'require', onnotice: m => console.log('  notice:', m.message) })
  try { await client.unsafe(sqlText) } finally { await client.end() }
}
console.log('Database is up to date.')
