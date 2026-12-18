// Seed production essentials: settings row, storage bucket and the two admin accounts.
//   npm run db:seed          essentials only
//   npm run db:seed:demo     also adds a sample catalogue and demo warranties (never in production)
// Admin accounts come from ADMIN1_* / ADMIN2_* in .env. Existing users are left untouched unless you pass --reset-passwords.
import { config, hasSupabase } from '../src/config.mjs'
import { closeDb, connectDb } from '../src/db/client.mjs'
import { seedDemo, seedSettings } from '../src/db/seed.mjs'
import * as auth from '../src/services/auth.mjs'
import { ensureBucket } from '../src/services/storage.mjs'

const args = new Set(process.argv.slice(2))
if (!hasSupabase()) { console.error('Set SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in .env first.'); process.exit(1) }
if (args.has('--demo') && config.isProd) { console.error('Refusing to seed demo data when NODE_ENV=production.'); process.exit(1) }

await connectDb()
console.log(await seedSettings() ? 'Created site settings with starter legal copy.' : 'Site settings already exist.')
try { console.log(await ensureBucket() ? `Created storage bucket "${config.supabase.bucket}".` : `Storage bucket "${config.supabase.bucket}" is ready.`) }
catch (e) { console.warn('Storage bucket check failed:', e.message) }

let failed = false
for (const n of [1, 2]) {
  const p = k => process.env[`ADMIN${n}_${k}`]
  if (!p('USERNAME') || !p('PASSWORD') || !p('EMAIL')) { console.warn(`ADMIN${n}_USERNAME / ADMIN${n}_EMAIL / ADMIN${n}_PASSWORD not set: skipping admin ${n}.`); continue }
  try {
    const existing = await auth.findProfileByLogin(p('USERNAME'))
    if (existing) {
      if (args.has('--reset-passwords')) { await auth.setPassword(existing.id, p('PASSWORD')); console.log(`Reset password for "${existing.username}".`) }
      else console.log(`Admin "${existing.username}" already exists.`)
      continue
    }
    const created = await auth.createStaff({ username: p('USERNAME'), email: p('EMAIL'), password: p('PASSWORD'), fullName: p('NAME') || p('USERNAME'), role: 'super_admin' })
    console.log(`Created super admin "${created.username}".`)
  } catch (e) { failed = true; console.error(`Could not create admin ${n}:`, e.message) }
}

if (args.has('--demo')) console.log(await seedDemo() ? 'Added demo catalogue and warranties (serial DEMO-001, order KY-1001, code DEMO2026).' : 'Catalogue is not empty: demo data skipped.')
await closeDb()
process.exit(failed ? 1 : 0)
