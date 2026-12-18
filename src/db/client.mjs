import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { config } from '../config.mjs'
import * as schema from './schema.mjs'

/** Live binding: import { db } and call connectDb() once at start-up. */
export let db = null
let closer = async () => {}
let driver = ''

/**
 * Connect to Postgres.
 *  - postgres://...   -> Supabase / any Postgres through postgres.js (production)
 *  - pglite://memory  -> in-process Postgres (PGlite) for tests and the offline local demo only
 */
export async function connectDb(url = config.db.url) {
  if (db) return db
  if (!url) throw new Error('DATABASE_URL is not set')
  if (url.startsWith('pglite://')) {
    if (config.isProd) throw new Error('PGlite must never be used in production')
    const { PGlite } = await import('@electric-sql/pglite')
    const { drizzle: drizzlePglite } = await import('drizzle-orm/pglite')
    const target = url.slice('pglite://'.length)
    const client = new PGlite(target === 'memory' ? undefined : target)
    db = drizzlePglite(client, { schema })
    closer = () => client.close()
    driver = 'pglite'
  } else {
    // prepare:false is required for Supabase's transaction pooler (port 6543).
    const client = postgres(url, {
      max: config.db.poolMax,
      prepare: false,
      ssl: config.db.ssl && !/localhost|127\.0\.0\.1/.test(url) ? 'require' : false,
      idle_timeout: 20,
      connect_timeout: 15,
      onnotice: () => {}
    })
    db = drizzle(client, { schema })
    closer = () => client.end({ timeout: 5 })
    driver = 'postgres'
  }
  return db
}

export const dbDriver = () => driver
export const closeDb = async () => { await closer(); db = null }

export async function pingDb() {
  await db.execute(sql`select 1`)
  return true
}

/** Apply the Drizzle SQL migrations in ./drizzle for whichever driver is connected. */
export async function runMigrations(folder = fileURLToPath(new URL('../../drizzle', import.meta.url))) {
  if (driver === 'pglite') {
    const { migrate } = await import('drizzle-orm/pglite/migrator')
    await migrate(db, { migrationsFolder: folder })
  } else {
    const { migrate } = await import('drizzle-orm/postgres-js/migrator')
    await migrate(db, { migrationsFolder: folder })
  }
}

export { schema }
