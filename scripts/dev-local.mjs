// Run the whole site OFFLINE with no Supabase or Resend account: an in-process Postgres (PGlite) plus in-memory
// stand-ins for Supabase Auth/Storage and Resend. For trying the UI only. Data is lost when you stop it.
//   npm run local     ->  http://localhost:3000/en/   and   http://localhost:3000/admin   (admin / Kyrox-Local-123)
import http from 'node:http'

const port = process.env.PORT || '3000'
const origin = `http://localhost:${port}`
Object.assign(process.env, {
  NODE_ENV: 'development', SITE_URL: origin, PORT: port, DATABASE_URL: 'pglite://memory', APP_SECRET: 'local-only-secret-local-only-secret-1234', LOG_LEVEL: process.env.LOG_LEVEL || 'info',
  SUPABASE_URL: `${origin}/__fake`, SUPABASE_ANON_KEY: 'local', SUPABASE_SERVICE_ROLE_KEY: 'local',
  RESEND_API_KEY: 'local', EMAIL_FROM: 'Kyrox PPF <noreply@localhost>', ENQUIRY_NOTIFY_TO: 'team@localhost'
})

const { connectDb, runMigrations } = await import('../src/db/client.mjs')
const { handle } = await import('../src/app.mjs')
const { setSupabaseOverride } = await import('../src/services/supabase.mjs')
const { setMailerOverride } = await import('../src/services/mailer.mjs')
const { seedDemo, seedSettings } = await import('../src/db/seed.mjs')
const { createStaff } = await import('../src/services/auth.mjs')
const { createFakeMailer, createFakeSupabase } = await import('../test/fakes.mjs')
const { config } = await import('../src/config.mjs')

const fakes = createFakeSupabase({ publicBase: `${origin}/__fake` })
const mailer = createFakeMailer()
setSupabaseOverride(fakes)
setMailerOverride(async m => { console.log(`[mail] to=${m.to.join(',')} subject="${m.subject}"`); return mailer.send(m) })
await connectDb()
await runMigrations()
await seedSettings()
await seedDemo()
await createStaff({ username: 'admin', email: 'admin@localhost.test', password: 'Kyrox-Local-123', fullName: 'Local Admin', role: 'super_admin' })
await createStaff({ username: 'staff', email: 'staff@localhost.test', password: 'Kyrox-Local-123', fullName: 'Local Staff', role: 'staff' })

http.createServer((req, res) => {
  // Serve uploaded images from the fake storage bucket.
  const m = req.url.match(/^\/__fake\/storage\/v1\/object\/public\/([\w-]+)\/(.+)$/)
  if (m) {
    const obj = fakes.state.objects.get(`${m[1]}/${decodeURIComponent(m[2])}`)
    if (!obj) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': obj.contentType }); return res.end(obj.bytes)
  }
  if (req.url === '/__fake/outbox') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(mailer.outbox, null, 2)) }
  return handle(req, res)
}).listen(Number(port), '127.0.0.1', () => {
  console.log(`\nLocal demo running (fake Supabase + fake email, in-memory data)\n  Site : ${origin}/en/\n  Admin: ${origin}/admin   user "admin" / "Kyrox-Local-123"  (also "staff", same password)\n  Demo warranty: serial DEMO-001, or order KY-1001 with code DEMO2026\n  Sent emails: ${origin}/__fake/outbox\n`)
})
void config
