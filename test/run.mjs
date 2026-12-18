// End-to-end tests: real HTTP server + real Postgres engine (PGlite) + fake Supabase Auth/Storage and fake Resend.
//   npm test
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHmac } from 'node:crypto'

const ORIGIN = 'http://localhost:3000'
Object.assign(process.env, {
  NODE_ENV: 'test', ADMIN_OVERVIEW: 'true', SITE_URL: ORIGIN, DATABASE_URL: 'pglite://memory', APP_SECRET: 'x'.repeat(40), LOG_LEVEL: 'silent',
  SUPABASE_URL: 'https://fake.supabase.test', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: 'service',
  RESEND_API_KEY: 're_test', EMAIL_FROM: 'Kyrox <noreply@example.org>', ENQUIRY_NOTIFY_TO: 'team@example.org',
  RESEND_WEBHOOK_SECRET: 'whsec_' + Buffer.from('test-secret').toString('base64'), GA_MEASUREMENT_ID: 'G-TEST123456'
})

const { connectDb, closeDb, runMigrations } = await import('../src/db/client.mjs')
const { handle } = await import('../src/app.mjs')
const { setSupabaseOverride } = await import('../src/services/supabase.mjs')
const { setMailerOverride } = await import('../src/services/mailer.mjs')
const { seedDemo, seedSettings } = await import('../src/db/seed.mjs')
const auth = await import('../src/services/auth.mjs')
const { verifySvix } = await import('../src/routes/site.mjs')
const { createFakeSupabase, createFakeMailer } = await import('./fakes.mjs')

const fakes = createFakeSupabase({ publicBase: 'https://fake.supabase.test' })
const mailer = createFakeMailer()
setSupabaseOverride(fakes)
setMailerOverride(mailer.send)
await connectDb()
await runMigrations()
await seedSettings()
await seedDemo()
const PW = 'Correct-Horse-9'
await auth.createStaff({ username: 'owner', email: 'owner@example.org', password: PW, fullName: 'Owner', role: 'super_admin' })
await auth.createStaff({ username: 'manager', email: 'manager@example.org', password: PW, role: 'admin' })
await auth.createStaff({ username: 'intern', email: 'intern@example.org', password: PW, role: 'staff' })

const server = http.createServer(handle)
await new Promise(r => server.listen(0, '127.0.0.1', r))
const base = 'http://127.0.0.1:' + server.address().port

class Client {
  constructor() { this.cookies = {} }
  async call(method, path, body, headers = {}) {
    const h = { origin: ORIGIN, cookie: Object.entries(this.cookies).map(([k, v]) => `${k}=${v}`).join('; '), ...headers }
    let payload = body
    if (body && !Buffer.isBuffer(body)) { h['content-type'] = 'application/json'; payload = JSON.stringify(body) }
    const res = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' })
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(';'); const [k, ...v] = kv.split('='); if (/Max-Age=0/.test(c)) delete this.cookies[k]; else this.cookies[k] = v.join('=') }
    const text = await res.text()
    let data = text
    if ((res.headers.get('content-type') || '').includes('json')) data = JSON.parse(text)
    return { status: res.status, headers: res.headers, data, text }
  }
  get = (p, h) => this.call('GET', p, undefined, h)
  post = (p, b, h) => this.call('POST', p, b ?? {}, h)
  put = (p, b) => this.call('PUT', p, b)
  del = p => this.call('DELETE', p)
  async login(username, password = PW) { const r = await this.post('/api/auth/login', { username, password }); assert.equal(r.status, 200, 'login ' + username); return r }
}

let passed = 0
const test = async (name, fn) => { try { await fn(); passed++; console.log('  ok  ' + name) } catch (e) { console.error('FAIL  ' + name + '\n', e); process.exitCode = 1 } }

const anon = new Client()

await test('public pages render in every language with SEO tags', async () => {
  for (const l of ['en', 'ta', 'hi']) {
    for (const suffix of ['', 'privacy', 'terms', 'products/kyrox-crystal']) {
      const r = await anon.get(`/${l}/${suffix}`)
      assert.equal(r.status, 200, `/${l}/${suffix}`)
      assert(!r.text.includes('undefined'), 'undefined in ' + suffix)
      assert(r.text.includes(`<html lang="${l}">`))
      assert(r.text.includes('rel="canonical"') && r.text.includes('hreflang="x-default"') && r.text.includes('og:title'))
      for (const m of r.text.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)) JSON.parse(m[1])
      assert(r.text.includes('analytics.js') && r.text.includes('G-TEST123456'))
    }
  }
  const home = await anon.get('/en/')
  assert(home.text.includes('FAQPage') && home.text.includes('"@type":"ItemList"'))
  assert((await anon.get('/en/products/kyrox-crystal')).text.includes('"@type":"Product"'))
  assert.equal((await anon.get('/en')).status, 301)
  assert.equal((await anon.get('/en/privacy/')).status, 301)
  const nf = await anon.get('/en/nope')
  assert.equal(nf.status, 404); assert(nf.text.includes('noindex'))
  assert.equal((await anon.get('/en/products/missing')).status, 404)
  const root = await anon.get('/', { 'accept-language': 'ta-IN,ta;q=0.9' })
  assert.equal(root.status, 302); assert.equal(root.headers.get('location'), '/ta/')
})

await test('robots, sitemap, manifest, health, security headers', async () => {
  const robots = await anon.get('/robots.txt')
  assert(robots.text.includes('Sitemap: ' + ORIGIN + '/sitemap.xml') && robots.text.includes('Disallow: /admin'))
  const map = await anon.get('/sitemap.xml')
  assert(map.text.includes('/en/products/kyrox-crystal') && map.text.includes('xhtml:link') && map.text.includes('/ta/'))
  assert.equal((await anon.get('/manifest.webmanifest')).data.name, 'Kyrox PPF')
  assert.equal((await anon.get('/healthz')).data.ok, true)
  assert.equal((await anon.get('/readyz')).data.db, true)
  const page = await anon.get('/en/')
  assert(page.headers.get('content-security-policy').includes('googletagmanager.com'))
  assert(page.headers.get('x-content-type-options') === 'nosniff' && page.headers.get('permissions-policy'))
  const adm = await anon.get('/admin')
  assert(adm.headers.get('content-security-policy').includes("script-src 'self'") && !adm.headers.get('content-security-policy').includes('google'))
  assert(adm.headers.get('x-robots-tag').includes('noindex'))
  assert.equal((await anon.get('/assets/style.css')).status, 200)
  assert.equal((await anon.get('/assets/../package.json')).status, 404)
})

await test('enquiry: validation, honeypot, storage, notification emails, rate limit', async () => {
  const good = { language: 'ta', name: 'Asha', city: 'Chennai', reach: 'asha@example.org', vehicle: 'Hyundai Creta', interest: 'Kyrox Crystal', message: 'Hello' }
  assert.equal((await anon.post('/api/enquiry', { ...good, reach: 'nonsense' })).status, 400)
  assert.equal((await anon.post('/api/enquiry', { ...good, language: 'xx' })).status, 400)
  assert.equal((await anon.post('/api/enquiry', { ...good, website: 'http://spam' })).data.ok, true) // honeypot is silent
  const before = mailer.outbox.length
  assert.equal((await anon.post('/api/enquiry', good)).data.ok, true)
  assert.equal((await anon.post('/api/enquiry', { ...good, reach: '+91 98765 43210', name: 'Ravi' })).data.ok, true)
  await new Promise(r => setTimeout(r, 150))
  const sent = mailer.outbox.slice(before)
  assert(sent.some(m => m.to[0] === 'team@example.org' && m.subject.includes('New enquiry')), 'staff alert')
  assert(sent.some(m => m.to[0] === 'asha@example.org' && /\p{L}/u.test(m.subject)), 'customer acknowledgement')
  assert.equal(sent.filter(m => m.to[0] === 'team@example.org').length, 2)
  const cross = await anon.call('POST', '/api/enquiry', good, { origin: 'https://evil.example' })
  assert.equal(cross.status, 403)
  let limited = 0
  for (let i = 0; i < 8; i++) if ((await anon.post('/api/enquiry', { ...good, website: '' })).status === 429) limited++
  assert(limited > 0, 'enquiry rate limit')
})

await test('warranty lookup by serial and by order + code, no data leaks', async () => {
  for (const l of ['en', 'ta', 'hi']) {
    const bySerial = await anon.post('/api/lookup', { language: l, mode: 'serial', identifier: 'demo-001' })
    assert.equal(bySerial.data.results.length, 1)
    assert.deepEqual(Object.keys(bySerial.data.results[0]).sort(), ['end', 'product', 'start', 'status', 'terms'])
    const byOrder = await anon.post('/api/lookup', { language: l, mode: 'order', identifier: 'ky-1001', code: 'demo2026' })
    assert.equal(byOrder.data.results.length, 2)
  }
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'order', identifier: 'KY-1001' })).data.error, 'missing')
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'order', identifier: 'KY-1001', code: 'WRONG' })).data.error, 'missing')
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'serial', identifier: 'NOPE' })).data.error, 'missing')
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'serial' })).status, 400)
})

await test('site: email warranty details (on file, typed address, no code, caps)', async () => {
  const c = new Client()
  const before = mailer.outbox.length
  let r = await c.post('/api/warranty-email', { language: 'en', mode: 'order', identifier: 'KY-1001', code: 'DEMO2026' })
  assert.equal(r.data.ok, true)
  let m = mailer.outbox[before]
  assert.equal(m.to[0], 'demo.customer@example.org')
  assert(m.text.includes('DEMO-001') && m.text.includes('DEMO-002'))
  assert(!m.text.includes('DEMO2026') && !m.html.includes('DEMO2026'), 'verification code must not be emailed from the site')
  r = await c.post('/api/warranty-email', { language: 'hi', mode: 'serial', identifier: 'DEMO-002', to: 'Someone@Example.org' })
  assert.equal(r.data.ok, true)
  assert.equal(mailer.outbox.at(-1).to[0], 'someone@example.org')
  assert.equal((await c.post('/api/warranty-email', { language: 'en', mode: 'serial', identifier: 'DEMO-002', to: 'bad' })).status, 400)
  assert.equal((await c.post('/api/warranty-email', { language: 'en', mode: 'serial', identifier: 'NOPE' })).data.error, 'missing')
  r = await c.post('/api/warranty-email', { language: 'en', mode: 'serial', identifier: 'DEMO-002', to: 'again@example.org' })
  assert.equal(r.status, 200)
  assert.equal((await c.post('/api/warranty-email', { language: 'en', mode: 'serial', identifier: 'DEMO-002', to: 'again2@example.org' })).status, 429) // 3 per serial per day
})

await test('admin API requires sign in, origin and JSON', async () => {
  assert.equal((await anon.get('/api/admin/products')).status, 401)
  assert.equal((await anon.post('/api/admin/products', {})).status, 401)
  const bad = await anon.post('/api/auth/login', { username: 'owner', password: 'wrong-password-1A' })
  assert.equal(bad.status, 401); assert.equal(bad.data.error, 'Incorrect username or password')
  assert.equal((await anon.post('/api/auth/login', { username: 'ghost', password: PW })).status, 401)
  assert.equal((await anon.call('POST', '/api/auth/login', { username: 'owner', password: PW }, { origin: 'https://evil.example' })).status, 403)
})

const owner = new Client(), manager = new Client(), intern = new Client()

await test('login sets HttpOnly cookies, me, logout, refresh', async () => {
  const r = await owner.login('owner')
  assert.equal(r.data.user.role, 'super_admin')
  const setCookie = r.headers.getSetCookie().join('\n')
  assert(/kx_at=.*HttpOnly.*SameSite=Strict/.test(setCookie) && /kx_rt=.*HttpOnly/.test(setCookie))
  assert.equal((await owner.get('/api/auth/me')).data.user.username, 'owner')
  await manager.login('manager'); await intern.login('intern')
  const temp = new Client(); await temp.login('owner@example.org') // email also works
  const refreshOnly = new Client(); refreshOnly.cookies.kx_rt = temp.cookies.kx_rt
  assert.equal((await refreshOnly.get('/api/auth/me')).status, 200) // expired access token is refreshed silently
  assert(refreshOnly.cookies.kx_at)
  await temp.post('/api/auth/logout')
  assert.equal((await temp.get('/api/auth/me')).status, 401)
})

let product, customer, warranty, second

await test('products: create with upload, validate, publish, optimistic locking, delete', async () => {
  const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(64, 1)])
  const up = await manager.call('POST', '/api/admin/upload', png, { 'content-type': 'image/png' })
  assert.equal(up.status, 201); assert(up.data.url.startsWith('https://fake.supabase.test/storage/v1/object/public/kyrox-ppf-product-images/products/'))
  assert.equal((await manager.call('POST', '/api/admin/upload', Buffer.from('not an image at all, just text'), { 'content-type': 'image/png' })).status, 400)
  assert.equal((await intern.call('POST', '/api/admin/upload', png, { 'content-type': 'image/png' })).status, 403)
  const tr = f => ({ finish: f, alt: 'alt ' + f, summary: '5 years', features: 'Self healing', terms: 'Terms apply' })
  const body = { name: 'Kyrox Aurora', state: 'published', imageUrl: up.data.url, imagePath: up.data.path, microns: 190, sortOrder: 5, i18n: { en: tr('Gloss'), ta: tr('பளபளப்பு'), hi: tr('ग्लॉस') } }
  assert.equal((await manager.post('/api/admin/products', { ...body, imageUrl: 'https://evil.example/x.png' })).status, 400)
  assert.equal((await manager.post('/api/admin/products', { ...body, i18n: { ...body.i18n, ta: { ...tr('x'), terms: '' } } })).status, 400) // required to publish
  assert.equal((await intern.post('/api/admin/products', body)).status, 403)
  const created = await manager.post('/api/admin/products', body)
  assert.equal(created.status, 201); product = created.data
  assert.equal(product.slug, 'kyrox-aurora')
  assert((await anon.get('/en/')).text.includes('Kyrox Aurora'), 'published product shows on site immediately')
  assert((await anon.get('/sitemap.xml')).text.includes('kyrox-aurora'))
  const upd = await manager.put('/api/admin/products/' + product.id, { ...product, name: 'Kyrox Aurora X', microns: 195 })
  assert.equal(upd.status, 200); assert.equal(upd.data.version, 2)
  assert.equal((await manager.put('/api/admin/products/' + product.id, { ...product, name: 'stale' })).status, 409)
  const list = await manager.get('/api/admin/products?q=aurora')
  assert.equal(list.data.total, 1); assert.equal(list.data.rows[0].i18n.ta.finish, 'பளபளப்பு')
  product = upd.data
})

await test('customers + enquiries: CRUD, convert, assign, export', async () => {
  assert.equal((await intern.post('/api/admin/customers', { name: 'No contact' })).status, 400)
  const c = await intern.post('/api/admin/customers', { name: 'Meena', city: 'Madurai', email: 'Meena@Example.org', phone: '98765 43210', language: 'ta' })
  assert.equal(c.status, 201); assert.equal(c.data.email, 'meena@example.org'); assert.equal(c.data.phone, '9876543210')
  customer = c.data
  const e = (await intern.get('/api/admin/enquiries?pageSize=50')).data
  assert(e.total >= 3)
  const first = e.rows.find(r => r.reach === 'asha@example.org')
  const upd = await intern.put('/api/admin/enquiries/' + first.id, { ...first, stage: 'contacted', notes: 'Called', assignedTo: (await owner.get('/api/admin/staff')).data.rows[0].id })
  assert.equal(upd.status, 200); assert.equal(upd.data.stage, 'contacted')
  assert.equal((await intern.put('/api/admin/enquiries/' + first.id, { ...first, stage: 'closed' })).status, 409)
  const conv = await intern.post(`/api/admin/enquiries/${first.id}/customer`)
  assert.equal(conv.data.created, true)
  assert.equal((await intern.post(`/api/admin/enquiries/${first.id}/customer`)).data.created, false)
  assert.equal((await intern.get('/api/admin/enquiries?filter=contacted')).data.total, 1)
  const csv = await manager.get('/api/admin/enquiries/export')
  assert(csv.headers.get('content-type').includes('text/csv') && csv.text.includes('asha@example.org'))
  assert.equal((await intern.del('/api/admin/customers/' + conv.data.customer.id)).status, 403)
  assert.equal((await manager.del('/api/admin/customers/' + conv.data.customer.id)).status, 200)
})

await test('warranties: create, order code sharing, history, revoke, email from dashboard', async () => {
  const terms = { en: 'EN terms', ta: 'TA terms', hi: 'HI terms' }
  const base = { orderId: 'ord-77', productId: product.id, customerId: customer.id, vehicle: 'Creta', installedOn: '2026-02-01', startsOn: '2026-02-01', endsOn: '2031-01-31', terms, notes: '' }
  assert.equal((await intern.post('/api/admin/warranties', { ...base, endsOn: '2025-01-01' })).status, 400)
  const a = await intern.post('/api/admin/warranties', base); assert.equal(a.status, 201); warranty = a.data
  const b = await intern.post('/api/admin/warranties', { ...base, productId: 1 }); second = b.data
  assert.match(warranty.serial, /^KX-[0-9A-F]{12}$/)
  assert.equal(warranty.orderId, 'ORD-77'); assert.equal(warranty.verificationCode, second.verificationCode)
  const other = await intern.post('/api/admin/warranties', { ...base, orderId: 'ORD-78' })
  assert.notEqual(other.data.verificationCode, warranty.verificationCode)
  // the issued product name is a snapshot
  await manager.put('/api/admin/products/' + product.id, { ...product, name: 'Renamed Film' })
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'serial', identifier: warranty.serial })).data.results[0].product, 'Kyrox Aurora X')
  const rev = await intern.put('/api/admin/warranties/' + warranty.id, { ...warranty, status: 'revoked' })
  assert.equal(rev.status, 200)
  assert.equal((await intern.put('/api/admin/warranties/' + warranty.id, { ...warranty, status: 'issued' })).status, 409)
  const detail = (await intern.get('/api/admin/warranties/' + warranty.id)).data
  assert.equal(detail.history.length, 2); assert.equal(detail.customer.name, 'Meena')
  assert.equal((await anon.post('/api/lookup', { language: 'en', mode: 'serial', identifier: warranty.serial })).data.results[0].status, 'Revoked')
  assert.equal((await intern.get('/api/admin/warranties?filter=revoked')).data.total, 1)
  assert((await intern.get('/api/admin/warranties?filter=expiring')).data.total === 0)
  // email from the dashboard, includes the code
  const prev = await intern.post(`/api/admin/warranties/${warranty.id}/preview`, { language: 'ta' })
  assert(prev.data.text.includes(warranty.serial) && prev.data.to === 'meena@example.org')
  const before = mailer.outbox.length
  const sent = await intern.post(`/api/admin/warranties/${warranty.id}/send`, { language: 'ta', to: 'meena@example.org' })
  assert.equal(sent.status, 200); assert.equal(sent.data.email.status, 'accepted')
  const mail = mailer.outbox[before]
  assert(mail.text.includes(warranty.verificationCode) && mail.html.includes('lang="ta"'))
  assert.equal((await intern.post(`/api/admin/warranties/${warranty.id}/send`, { language: 'en', to: 'nope' })).status, 400)
  const failed = await intern.post(`/api/admin/warranties/${warranty.id}/send`, { language: 'en', to: 'fail@example.org' })
  assert.equal(failed.status, 502)
  const log = (await intern.get('/api/admin/emails')).data
  assert(log.rows.some(r => r.status === 'failed' && r.error.includes('simulated')) && log.rows.some(r => r.kind === 'warranty' && r.sender === 'intern'))
  assert.equal((await intern.get('/api/admin/warranties/export')).status, 200)
})

await test('email delivery webhook (Svix signature)', async () => {
  const row = (await intern.get('/api/admin/emails?q=meena')).data.rows.find(r => r.providerId)
  const secret = process.env.RESEND_WEBHOOK_SECRET
  const payload = JSON.stringify({ type: 'email.delivered', data: { email_id: row.providerId } })
  const id = 'msg_1', ts = String(Math.floor(Date.now() / 1000))
  const sig = 'v1,' + createHmac('sha256', Buffer.from(secret.replace('whsec_', ''), 'base64')).update(`${id}.${ts}.${payload}`).digest('base64')
  assert(verifySvix({ 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': sig }, payload, secret))
  assert(!verifySvix({ 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': 'v1,AAAA' }, payload, secret))
  const send = (s, body = payload) => fetch(base + '/api/webhooks/resend', { method: 'POST', headers: { 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': s, 'content-type': 'application/json' }, body })
  assert.equal((await send('v1,AAAA')).status, 401)
  assert.equal((await send(sig)).status, 200)
  const after = (await intern.get('/api/admin/emails?q=meena')).data.rows.find(r => r.providerId === row.providerId)
  assert.equal(after.status, 'delivered')
})

await test('settings, stats, audit log, permissions', async () => {
  const s = (await manager.get('/api/admin/settings')).data
  const input = { ...s, whatsapp: '+91 98765 43210', phone: '+914412345678', email: 'hello@kyrox.example', city: 'Chennai', region: 'Tamil Nadu', street: '1 Main Road', postcode: '600001', instagram: 'https://instagram.com/kyrox' }
  assert.equal((await intern.put('/api/admin/settings', input)).status, 403)
  assert.equal((await manager.put('/api/admin/settings', { ...input, whatsapp: '9876543210' })).status, 400) // needs country code
  assert.equal((await manager.put('/api/admin/settings', input)).status, 200)
  const home = (await anon.get('/en/')).text
  assert(home.includes('wa.me/919876543210') && home.includes('AutomotiveBusiness') && home.includes('tel:+914412345678'))
  const stats = (await owner.get('/api/admin/stats')).data
  assert(stats.totals.newEnquiries >= 1 && stats.totals.activeWarranties >= 2 && stats.series.length === 30 && stats.totals.publishedProducts >= 4)
  assert(stats.events.form >= 1)
  const audit = (await manager.get('/api/admin/audit')).data
  assert(audit.rows.some(r => r.action === 'product.create' || r.action === 'products.create'))
  assert.equal((await intern.get('/api/admin/audit')).status, 403)
  assert.equal((await manager.get('/api/admin/users')).status, 403)
})

await test('users: create, role changes, disable, password reset, safeguards', async () => {
  const list = (await owner.get('/api/admin/users')).data.rows
  assert.equal(list.length, 3)
  assert.equal((await owner.post('/api/admin/users', { username: 'Bad Name', email: 'x@example.org', password: PW, role: 'staff' })).status, 400)
  assert.equal((await owner.post('/api/admin/users', { username: 'weak', email: 'weak@example.org', password: 'short', role: 'staff' })).status, 400)
  assert.equal((await owner.post('/api/admin/users', { username: 'owner', email: 'o2@example.org', password: PW, role: 'staff' })).status, 409)
  const made = await owner.post('/api/admin/users', { username: 'newbie', email: 'newbie@example.org', password: PW, role: 'staff', fullName: 'New Person' })
  assert.equal(made.status, 201)
  const nb = new Client(); await nb.login('newbie')
  const me = list.find(u => u.username === 'owner')
  assert.equal((await owner.put('/api/admin/users/' + me.id, { role: 'staff' })).status, 400)
  assert.equal((await owner.del('/api/admin/users/' + me.id)).status, 400)
  assert.equal((await owner.put('/api/admin/users/' + made.data.id, { role: 'admin' })).data.role, 'admin')
  assert.equal((await owner.put('/api/admin/users/' + made.data.id, { active: false })).data.active, false)
  assert.equal((await nb.get('/api/auth/me')).status, 401, 'disabled user is locked out immediately')
  assert.equal((await new Client().post('/api/auth/login', { username: 'newbie', password: PW })).status, 401)
  await owner.put('/api/admin/users/' + made.data.id, { active: true })
  assert.equal((await owner.post(`/api/admin/users/${made.data.id}/password`, { password: 'Another-Pass-77x' })).status, 200)
  await new Client().login('newbie', 'Another-Pass-77x')
  assert.equal((await manager.post(`/api/admin/users/${made.data.id}/password`, { password: PW })).status, 403)
  // change own password requires the current one
  assert.equal((await manager.post('/api/auth/password', { current: 'wrong', password: 'Brand-New-Pass-5' })).status, 400)
  assert.equal((await manager.post('/api/auth/password', { current: PW, password: 'Brand-New-Pass-5' })).status, 200)
  await new Client().login('manager', 'Brand-New-Pass-5')
  assert.equal((await owner.del('/api/admin/users/' + made.data.id)).status, 200)
})

await test('login throttling', async () => {
  const c = new Client()
  let last
  for (let i = 0; i < 14; i++) last = await c.post('/api/auth/login', { username: 'throttle-me', password: 'nope' })
  assert.equal(last.status, 429)
})

await test('delete product removes it from the site', async () => {
  assert.equal((await intern.del('/api/admin/products/' + product.id)).status, 403)
  assert.equal((await manager.del('/api/admin/products/' + product.id)).status, 200)
  assert(!(await anon.get('/en/')).text.includes('Kyrox Aurora X'))
  assert.equal((await anon.get('/en/products/kyrox-aurora')).status, 404)
  // the warranty issued earlier keeps its snapshot name
  const kept = (await owner.get('/api/admin/warranties/' + warranty.id)).data
  assert.equal(kept.productName, 'Kyrox Aurora X'); assert.equal(kept.productId, null)
})

server.close()
await closeDb()
console.log(`\n${passed} test groups passed${process.exitCode ? ' (with failures above)' : ''}`)
process.exit(process.exitCode || 0)
