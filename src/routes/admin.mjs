import { eq } from 'drizzle-orm'
import { config, hasEmail } from '../config.mjs'
import { db } from '../db/client.mjs'
import * as repo from '../db/repo.mjs'
import { profiles } from '../db/schema.mjs'
import { languages } from '../i18n/copy.mjs'
import { clientIp, ensure, fail, json, mime, readBody, readJson, respond } from '../lib/http.mjs'
import { assertSameOrigin, rateLimit } from '../lib/security.mjs'
import * as v from '../lib/validate.mjs'
import { audit } from '../services/audit.mjs'
import * as auth from '../services/auth.mjs'
import { deliver, enquiryAckEmail, looksLikeEmail, warrantyEmail } from '../services/emails.mjs'
import { emailEnabled } from '../services/mailer.mjs'
import * as storage from '../services/storage.mjs'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const system = () => ({
  email: emailEnabled(), emailFrom: hasEmail() ? config.email.from : '', alertRecipients: config.email.enquiryTo.length,
  analytics: !!config.analytics.gaId, gaId: config.analytics.gaId, storageBucket: config.supabase.bucket, origin: config.origin,
  webhook: !!config.email.webhookSecret, env: config.env, overview: config.admin.overview
})

// ---- CSV export (guards against spreadsheet formula injection) --------------------------------------------
const csvCell = x => {
  let s = x == null ? '' : x instanceof Date ? x.toISOString() : typeof x === 'object' ? JSON.stringify(x) : String(x)
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s
  return /[",\n\r]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s
}
const toCsv = (rows, cols) => '\ufeff' + [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n') + '\r\n'

const exportQuery = q => ({ ...q, page: 1, pageSize: 5000 })

// ---- generic CRUD wrapper ----------------------------------------------------------------------------------------
function crud({ name, label, schema, list, get, save, remove, writePerm, csv, check }) {
  return async ctx => {
    const { req, res, method, id, sub, query, user, ip } = ctx
    if (method === 'GET' && !id) return json(req, res, await list(query))
    if (method === 'GET' && id === 'export') {
      auth.requirePermission(user, 'export')
      const data = await list(exportQuery(query))
      await audit(user, `${name}.export`, name, '', { rows: data.rows.length }, ip)
      return respond(req, res, { type: mime.csv, body: toCsv(data.rows, csv), headers: { 'Content-Disposition': `attachment; filename="kyrox-${name}-${new Date().toISOString().slice(0, 10)}.csv"`, 'Cache-Control': 'no-store' } })
    }
    const numericId = id && /^\d+$/.test(id) ? Number(id) : null
    if (method === 'GET') { const row = numericId && await get(numericId); return row ? json(req, res, row) : fail(404, `${label} not found`) }
    if (method === 'POST' && !id) {
      auth.requirePermission(user, writePerm)
      const input = v.parse(schema, await readJson(req, 200_000))
      if (check) await check(input)
      const row = await save(input, null, user)
      await audit(user, `${name}.create`, name, row.id, { label: row.name ?? row.orderId ?? '' }, ip)
      return json(req, res, row, 201)
    }
    ensure(numericId, 'Invalid id')
    if (method === 'PUT') {
      auth.requirePermission(user, writePerm)
      const input = v.parse(schema, await readJson(req, 200_000))
      if (check) await check(input)
      const row = await save(input, numericId, user)
      await audit(user, `${name}.update`, name, numericId, { label: row.name ?? row.orderId ?? '' }, ip)
      return json(req, res, row)
    }
    if (method === 'DELETE') {
      auth.requirePermission(user, 'delete')
      const row = await remove(numericId)
      await audit(user, `${name}.delete`, name, numericId, { label: row.name ?? row.orderId ?? '' }, ip)
      return json(req, res, { ok: true })
    }
    return fail(405, 'Method not allowed')
  }
}

const products = crud({
  name: 'products', label: 'Product', schema: v.productInput, writePerm: 'products:write',
  list: repo.listProducts, get: repo.getProduct,
  check: input => {
    ensure(storage.isAllowedImageUrl(input.imageUrl), 'Choose an uploaded or bundled product image')
    ensure(!input.imagePath || /^products\/[\w/.-]+$/.test(input.imagePath), 'Invalid image path')
  },
  save: async (input, id) => {
    const before = id ? await repo.getProduct(id) : null
    const saved = await repo.saveProduct(input, id)
    // Clean up the replaced upload if nothing else uses it.
    if (before?.imagePath && before.imagePath !== saved.imagePath) storage.removeObject(before.imagePath).catch(() => {})
    return saved
  },
  remove: async id => {
    const product = await repo.deleteProduct(id)
    if (product.imagePath) storage.removeObject(product.imagePath).catch(() => {})
    return product
  },
  csv: ['id', 'name', 'slug', 'state', 'microns', 'sortOrder', 'imageUrl', 'updatedAt']
})

const customers = crud({
  name: 'customers', label: 'Customer', schema: v.customerInput, writePerm: 'customers:write',
  list: repo.listCustomers, get: repo.getCustomer, save: (input, id) => repo.saveCustomer(input, id), remove: repo.deleteCustomer,
  csv: ['id', 'name', 'city', 'email', 'phone', 'language', 'notes', 'createdAt']
})

const enquiries = crud({
  name: 'enquiries', label: 'Enquiry', schema: v.enquiryInput, writePerm: 'enquiries:write',
  list: repo.listEnquiries, get: repo.getEnquiry, save: (input, id) => repo.saveEnquiry(input, id), remove: repo.deleteEnquiry,
  csv: ['id', 'createdAt', 'name', 'city', 'reach', 'vehicle', 'interest', 'message', 'language', 'stage', 'assignee', 'source', 'notes']
})

const warranties = crud({
  name: 'warranties', label: 'Warranty', schema: v.warrantyInput, writePerm: 'warranties:write',
  list: repo.listWarranties, get: repo.getWarrantyDetail, save: (input, id, user) => repo.saveWarranty(input, user, id), remove: repo.deleteWarranty,
  csv: ['id', 'orderId', 'serial', 'productName', 'customerName', 'customerEmail', 'vehicle', 'installedOn', 'startsOn', 'endsOn', 'status', 'createdAt']
})

// ---- actions ---------------------------------------------------------------------------------------------------------
async function warrantyAction(ctx) {
  const { req, res, id, sub, user, ip } = ctx
  const w = await repo.getWarranty(Number(id))
  if (!w) fail(404, 'Warranty not found')
  const body = await readJson(req)
  const language = v.parse(v.lang, body.language ?? 'en')
  const customer = w.customerId ? await repo.getCustomer(w.customerId) : null
  const message = warrantyEmail(w, language, { includeCode: body.includeCode !== false, customerName: customer?.name ?? '' })
  if (sub === 'preview') return json(req, res, { subject: message.subject, text: message.text, to: customer?.email ?? '' })
  auth.requirePermission(user, 'warranties:send')
  ensure(emailEnabled(), 'Email is not configured. Set RESEND_API_KEY and EMAIL_FROM.', 503)
  const to = String(body.to || '').trim().toLowerCase()
  ensure(looksLikeEmail(to), 'Enter a valid recipient email address')
  await rateLimit(`admin-send:${user.id}`, 60, 3600)
  const row = await deliver({ kind: 'warranty', trigger: 'admin', to, language, message, warrantyId: w.id, sentBy: user.id })
  await audit(user, 'warranty.email', 'warranties', w.id, { to, language }, ip)
  return json(req, res, { ok: true, email: row })
}

async function enquiryAction(ctx) {
  const { req, res, id, sub, user, ip } = ctx
  const e = await repo.getEnquiry(Number(id))
  if (!e) fail(404, 'Enquiry not found')
  if (sub === 'customer') {
    auth.requirePermission(user, 'customers:write')
    const { customer, created } = await repo.customerFromEnquiry(e)
    if (created) await audit(user, 'customers.create', 'customers', customer.id, { label: customer.name, from: `enquiry:${e.id}` }, ip)
    return json(req, res, { customer, created })
  }
  if (sub === 'reply') { // re-send the automatic acknowledgement
    auth.requirePermission(user, 'enquiries:write')
    ensure(e.reachType === 'email', 'This enquiry has no email address')
    ensure(emailEnabled(), 'Email is not configured', 503)
    const row = await deliver({ kind: 'enquiry_ack', trigger: 'admin', to: e.reach, language: e.language, message: enquiryAckEmail(e), enquiryId: e.id, sentBy: user.id })
    await audit(user, 'enquiry.email', 'enquiries', e.id, { to: e.reach }, ip)
    return json(req, res, { ok: true, email: row })
  }
  return fail(404, 'Not found')
}

async function settings(ctx) {
  const { req, res, method, user, ip } = ctx
  if (method === 'GET') return json(req, res, await repo.getSettings({ useCache: false }))
  ensure(method === 'PUT', 'Method not allowed', 405)
  auth.requirePermission(user, 'settings:write')
  const input = v.parse(v.settingsInput, await readJson(req, 200_000))
  const saved = await repo.saveSettings(input, user)
  await audit(user, 'settings.update', 'settings', '1', {}, ip)
  return json(req, res, saved)
}

async function upload(ctx) {
  const { req, res, method, user, ip } = ctx
  ensure(method === 'POST', 'Method not allowed', 405)
  auth.requirePermission(user, 'products:write')
  await rateLimit(`upload:${user.id}`, 60, 3600)
  const bytes = await readBody(req, storage.MAX_IMAGE_BYTES + 1024)
  const result = await storage.uploadProductImage(bytes)
  await audit(user, 'upload.image', 'storage', result.path, { bytes: bytes.length }, ip)
  return json(req, res, result, 201)
}

async function emails(ctx) {
  const { req, res, method, id, sub, user, ip } = ctx
  if (method === 'GET') return json(req, res, await repo.listEmails(ctx.query))
  if (method === 'POST' && id === 'test') { // verify the Resend configuration end to end
    auth.requirePermission(user, 'settings:write')
    ensure(emailEnabled(), 'Email is not configured. Set RESEND_API_KEY and EMAIL_FROM.', 503)
    const body = await readJson(req)
    const to = String(body.to || user.email).trim().toLowerCase()
    ensure(looksLikeEmail(to), 'Enter a valid email address')
    const row = await deliver({
      kind: 'test', trigger: 'admin', to, sentBy: user.id,
      message: { subject: 'Kyrox PPF test email', text: 'Email delivery from the Kyrox PPF dashboard is working.', html: '<p>Email delivery from the <b>Kyrox PPF</b> dashboard is working.</p>' }
    })
    await audit(user, 'email.test', 'emails', row.id, { to }, ip)
    return json(req, res, { ok: true, email: row })
  }
  return fail(405, 'Method not allowed')
}

// ---- staff users (super admins) ---------------------------------------------------------------------------------------
async function users(ctx) {
  const { req, res, method, id, sub, user, ip } = ctx
  auth.requirePermission(user, 'users')
  if (method === 'GET' && !id) return json(req, res, { rows: (await repo.listStaff()).map(auth.publicProfile) })
  if (method === 'POST' && !id) {
    const input = v.parse(v.staffCreate, await readJson(req))
    const created = await auth.createStaff(input)
    await audit(user, 'user.create', 'users', created.id, { username: created.username, role: created.role }, ip)
    return json(req, res, auth.publicProfile(created), 201)
  }
  ensure(UUID.test(id), 'Invalid user id')
  const target = await auth.findProfile(id)
  if (!target) fail(404, 'User not found')
  const supers = (await repo.listStaff()).filter(p => p.role === 'super_admin' && p.active)
  const lastSuper = target.role === 'super_admin' && target.active && supers.length <= 1

  if (method === 'POST' && sub === 'password') {
    const { password } = await readJson(req)
    await auth.setPassword(id, password)
    await audit(user, 'user.password_reset', 'users', id, { username: target.username }, ip)
    return json(req, res, { ok: true })
  }
  if (method === 'PUT') {
    const b = await readJson(req)
    const role = b.role ?? target.role, active = b.active ?? target.active
    ensure(auth.ROLES.includes(role), 'Unknown role')
    ensure(!(id === user.id && (role !== target.role || active === false)), 'You cannot change your own role or disable yourself')
    ensure(!(lastSuper && (role !== 'super_admin' || active === false)), 'At least one active super admin is required')
    await db.update(profiles).set({ role, fullName: String(b.fullName ?? target.fullName).trim().slice(0, 120) }).where(eq(profiles.id, id))
    if (active !== target.active) await auth.setActive(id, !!active)
    await audit(user, 'user.update', 'users', id, { username: target.username, role, active }, ip)
    return json(req, res, auth.publicProfile(await auth.findProfile(id)))
  }
  if (method === 'DELETE') {
    ensure(id !== user.id, 'You cannot delete your own account')
    ensure(!lastSuper, 'At least one active super admin is required')
    await auth.removeStaff(id)
    await audit(user, 'user.delete', 'users', id, { username: target.username }, ip)
    return json(req, res, { ok: true })
  }
  return fail(405, 'Method not allowed')
}

// ---- router -----------------------------------------------------------------------------------------------------------------
const ROUTE = /^\/api\/admin\/([a-z]+)(?:\/([\w-]+))?(?:\/([a-z]+))?$/

export async function handleAdminApi(req, res, url) {
  const ip = clientIp(req)
  const method = req.method
  if (!['GET', 'HEAD'].includes(method)) assertSameOrigin(req, { json: ['POST', 'PUT', 'PATCH'].includes(method) && !url.pathname.endsWith('/upload') })
  const path = url.pathname

  // ---- authentication endpoints (no session required) ----
  if (path === '/api/auth/login') {
    ensure(method === 'POST', 'Method not allowed', 405)
    await rateLimit(`login:${ip}`, config.limits.login)
    const body = await readJson(req)
    const username = String(body.username ?? '').trim().toLowerCase()
    await rateLimit(`login-user:${username.slice(0, 64)}`, config.limits.login)
    const { session, profile } = await auth.login(username, body.password)
    res.setHeader('Set-Cookie', auth.sessionCookies(session))
    await audit(profile, 'auth.login', 'session', profile.id, {}, ip)
    return json(req, res, { user: auth.publicProfile(profile), system: system() })
  }
  if (path === '/api/auth/logout') {
    ensure(method === 'POST', 'Method not allowed', 405)
    await auth.logout(req)
    res.setHeader('Set-Cookie', auth.clearCookies())
    return json(req, res, { ok: true })
  }

  const user = await auth.authenticate(req, res)
  if (!user) return json(req, res, { error: 'Sign in required' }, 401, { 'Set-Cookie': auth.clearCookies() })

  if (path === '/api/auth/me') return json(req, res, { user: auth.publicProfile(user), system: system(), languages })
  if (path === '/api/auth/password') {
    ensure(method === 'POST', 'Method not allowed', 405)
    await rateLimit(`pw:${user.id}`, 10)
    const body = await readJson(req)
    // Re-verify the current password before allowing a change.
    await auth.login(user.username, body.current).catch(() => fail(400, 'Current password is incorrect'))
    await auth.setPassword(user.id, body.password)
    await audit(user, 'auth.password_change', 'users', user.id, {}, ip)
    return json(req, res, { ok: true })
  }

  const m = path.match(ROUTE)
  if (!m) return fail(404, 'Not found')
  const [, resource, id, sub] = m
  const query = v.listQuery(url.searchParams)
  const ctx = { req, res, url, method, id, sub, query, user, ip }

  if (method === 'GET') auth.requirePermission(user, 'read')

  switch (resource) {
    case 'stats': if (!config.admin.overview) fail(404, 'Overview is disabled'); return json(req, res, await repo.dashboardStats())
    case 'products': return products(ctx)
    case 'customers': return customers(ctx)
    case 'enquiries': return id && sub && method === 'POST' ? enquiryAction(ctx) : enquiries(ctx)
    case 'warranties': return id && ['send', 'preview'].includes(sub) && method === 'POST' ? warrantyAction(ctx) : warranties(ctx)
    case 'settings': return settings(ctx)
    case 'upload': return upload(ctx)
    case 'emails': auth.requirePermission(user, 'emails:read'); return emails(ctx)
    case 'audit': auth.requirePermission(user, 'audit:read'); return json(req, res, await repo.listAudit(query))
    case 'users': return users(ctx)
    case 'staff': return json(req, res, { rows: (await repo.listStaff()).filter(p => p.active).map(p => ({ id: p.id, username: p.username, fullName: p.fullName })) })
    default: return fail(404, 'Not found')
  }
}
