// Data access layer. Every query goes through Drizzle ORM; no string-built SQL with user input.
import { randomBytes } from 'node:crypto'
import { and, asc, count, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from 'drizzle-orm'
import { db } from './client.mjs'
import {
  auditLog, conversionEvents, customers, emailLog, enquiries, productTranslations, products, profiles,
  siteSettings, warranties, warrantyHistory
} from './schema.mjs'
import { languages } from '../i18n/copy.mjs'
import { HttpError, ensure } from '../lib/http.mjs'
import { addDays, todayIST } from '../lib/dates.mjs'
import { slugify } from '../lib/validate.mjs'

const token = (bytes = 6) => randomBytes(bytes).toString('hex').toUpperCase()
const like = q => `%${q.replace(/[\\%_]/g, '\\$&')}%`
const conflict = () => new HttpError(409, 'This record was changed by someone else. Reload it and try again.')
const notFound = what => new HttpError(404, `${what} not found`)

// ---- tiny in-memory cache for public pages (invalidated on every admin write) ----------------
const cache = { at: 0, settings: null, catalog: null }
export const invalidateCache = () => { cache.at = 0; cache.settings = null; cache.catalog = null }
const fresh = () => Date.now() - cache.at < 30_000
const touch = () => { if (!fresh()) { cache.settings = null; cache.catalog = null; cache.at = Date.now() } }

// ---- settings --------------------------------------------------------------------------------
const emptyLang = () => Object.fromEntries(languages.map(l => [l, '']))
const defaultSettings = () => ({ id: 1, whatsapp: '', phone: '', email: '', instagram: '', facebook: '', youtube: '', street: '', city: '', region: '', postcode: '', hours: '', area: emptyLang(), privacy: emptyLang(), terms: emptyLang() })

export async function getSettings({ useCache = true } = {}) {
  if (useCache) { touch(); if (cache.settings) return cache.settings }
  const [row] = await db.select().from(siteSettings).where(eq(siteSettings.id, 1)).limit(1)
  const value = { ...defaultSettings(), ...(row ?? {}) }
  if (useCache) cache.settings = value
  return value
}

export async function saveSettings(input, actor) {
  const values = { ...input, updatedBy: actor?.id ?? null, updatedAt: new Date() }
  await db.insert(siteSettings).values({ id: 1, ...values }).onConflictDoUpdate({ target: siteSettings.id, set: values })
  invalidateCache()
  return getSettings({ useCache: false })
}

// ---- products --------------------------------------------------------------------------------
async function withTranslations(rows) {
  if (!rows.length) return []
  const trs = await db.select().from(productTranslations).where(inArray(productTranslations.productId, rows.map(r => r.id)))
  return rows.map(p => ({
    ...p,
    i18n: Object.fromEntries(languages.map(l => {
      const t = trs.find(x => x.productId === p.id && x.lang === l)
      return [l, { finish: t?.finish ?? '', alt: t?.alt ?? '', summary: t?.summary ?? '', features: t?.features ?? '', terms: t?.terms ?? '' }]
    }))
  }))
}

export async function getCatalog() {
  touch()
  if (cache.catalog) return cache.catalog
  const rows = await db.select().from(products).where(eq(products.state, 'published')).orderBy(asc(products.sortOrder), asc(products.id))
  const value = await withTranslations(rows)
  cache.catalog = value
  return value
}

export async function getProduct(idValue) {
  const [row] = await db.select().from(products).where(eq(products.id, idValue)).limit(1)
  return row ? (await withTranslations([row]))[0] : null
}

async function uniqueSlug(base, selfId) {
  const root = slugify(base) || 'film'
  for (let n = 1; n < 50; n++) {
    const candidate = n === 1 ? root : `${root}-${n}`
    const [hit] = await db.select({ id: products.id }).from(products).where(and(eq(products.slug, candidate), selfId ? ne(products.id, selfId) : undefined)).limit(1)
    if (!hit) return candidate
  }
  return `${root}-${token(3).toLowerCase()}`
}

export async function saveProduct(input, selfId = null) {
  const slug = await uniqueSlug(input.slug || input.name, selfId)
  const base = { slug, name: input.name, state: input.state, imageUrl: input.imageUrl, imagePath: input.imagePath, microns: input.microns, sortOrder: input.sortOrder }
  const savedId = await db.transaction(async tx => {
    let row
    if (selfId) {
      ensure(input.version, 'Missing version')
      const [existing] = await tx.select({ id: products.id }).from(products).where(eq(products.id, selfId))
      if (!existing) throw notFound('Product')
      ;[row] = await tx.update(products).set({ ...base, version: sql`${products.version} + 1`, updatedAt: new Date() })
        .where(and(eq(products.id, selfId), eq(products.version, input.version))).returning()
      if (!row) throw conflict()
    } else {
      ;[row] = await tx.insert(products).values(base).returning()
    }
    for (const lang of languages) {
      const t = input.i18n[lang]
      await tx.insert(productTranslations).values({ productId: row.id, lang, ...t })
        .onConflictDoUpdate({ target: [productTranslations.productId, productTranslations.lang], set: t })
    }
    return row.id
  })
  invalidateCache()
  return getProduct(savedId)
}

export async function deleteProduct(idValue) {
  const product = await getProduct(idValue)
  if (!product) throw notFound('Product')
  await db.delete(products).where(eq(products.id, idValue))
  invalidateCache()
  return product
}

// ---- generic list helpers --------------------------------------------------------------------
const orderBy = (map, sort, fallback) => {
  const desc_ = sort.startsWith('-')
  const col = map[sort.replace(/^-/, '')]
  return col ? (desc_ ? desc(col) : asc(col)) : fallback
}

async function paged(query, where, countFrom, { page, pageSize }) {
  const [{ total }] = await db.select({ total: count() }).from(countFrom).where(where)
  const rows = await query.limit(pageSize).offset((page - 1) * pageSize)
  return { rows, total, page, pageSize }
}

export async function listProducts(q) {
  const where = and(
    q.filter ? eq(products.state, q.filter) : undefined,
    q.q ? or(ilike(products.name, like(q.q)), ilike(products.slug, like(q.q))) : undefined
  )
  const base = db.select().from(products).where(where).orderBy(orderBy({ name: products.name, microns: products.microns, updatedAt: products.updatedAt, sortOrder: products.sortOrder }, q.sort, asc(products.sortOrder)), asc(products.id))
  const res = await paged(base, where, products, q)
  res.rows = await withTranslations(res.rows)
  return res
}

export async function listCustomers(q) {
  const where = q.q ? or(ilike(customers.name, like(q.q)), ilike(customers.email, like(q.q)), ilike(customers.phone, like(q.q)), ilike(customers.city, like(q.q))) : undefined
  const base = db.select().from(customers).where(where).orderBy(orderBy({ name: customers.name, city: customers.city, createdAt: customers.createdAt }, q.sort, desc(customers.id)))
  return paged(base, where, customers, q)
}

export async function listEnquiries(q) {
  const where = and(
    q.filter ? eq(enquiries.stage, q.filter) : undefined,
    q.q ? or(ilike(enquiries.name, like(q.q)), ilike(enquiries.city, like(q.q)), ilike(enquiries.reach, like(q.q)), ilike(enquiries.vehicle, like(q.q)), ilike(enquiries.interest, like(q.q))) : undefined
  )
  const base = db.select({ e: enquiries, assignee: profiles.username }).from(enquiries).leftJoin(profiles, eq(profiles.id, enquiries.assignedTo))
    .where(where).orderBy(orderBy({ createdAt: enquiries.createdAt, name: enquiries.name, city: enquiries.city, stage: enquiries.stage }, q.sort, desc(enquiries.id)))
  const res = await paged(base, where, enquiries, q)
  res.rows = res.rows.map(r => ({ ...r.e, assignee: r.assignee }))
  return res
}

const coverageWhere = (filter, today = todayIST()) => {
  switch (filter) {
    case 'revoked': return eq(warranties.status, 'revoked')
    case 'active': return and(eq(warranties.status, 'issued'), lte(warranties.startsOn, today), gte(warranties.endsOn, today))
    case 'pending': return and(eq(warranties.status, 'issued'), sql`${warranties.startsOn} > ${today}`)
    case 'expired': return and(eq(warranties.status, 'issued'), sql`${warranties.endsOn} < ${today}`)
    case 'expiring': return and(eq(warranties.status, 'issued'), gte(warranties.endsOn, today), lte(warranties.endsOn, addDays(today, 60)))
    default: return undefined
  }
}

export async function listWarranties(q) {
  const where = and(
    coverageWhere(q.filter),
    q.q ? or(ilike(warranties.serial, like(q.q)), ilike(warranties.orderId, like(q.q)), ilike(warranties.productName, like(q.q)), ilike(warranties.vehicle, like(q.q)), ilike(customers.name, like(q.q)), ilike(customers.email, like(q.q))) : undefined
  )
  const base = db.select({ w: warranties, customerName: customers.name, customerEmail: customers.email }).from(warranties)
    .leftJoin(customers, eq(customers.id, warranties.customerId)).where(where)
    .orderBy(orderBy({ endsOn: warranties.endsOn, createdAt: warranties.createdAt, orderId: warranties.orderId, productName: warranties.productName }, q.sort, desc(warranties.id)))
  const [{ total }] = await db.select({ total: count() }).from(warranties).leftJoin(customers, eq(customers.id, warranties.customerId)).where(where)
  const rows = await base.limit(q.pageSize).offset((q.page - 1) * q.pageSize)
  return { rows: rows.map(r => ({ ...r.w, customerName: r.customerName, customerEmail: r.customerEmail })), total, page: q.page, pageSize: q.pageSize }
}

export async function listEmails(q) {
  const where = and(
    q.filter ? eq(emailLog.status, q.filter) : undefined,
    q.q ? or(ilike(emailLog.toEmail, like(q.q)), ilike(emailLog.subject, like(q.q))) : undefined
  )
  const base = db.select({ e: emailLog, sender: profiles.username }).from(emailLog).leftJoin(profiles, eq(profiles.id, emailLog.sentBy)).where(where).orderBy(desc(emailLog.id))
  const res = await paged(base, where, emailLog, q)
  res.rows = res.rows.map(r => ({ ...r.e, sender: r.sender }))
  return res
}

export async function listAudit(q) {
  const where = q.q ? or(ilike(auditLog.actorName, like(q.q)), ilike(auditLog.action, like(q.q)), ilike(auditLog.entity, like(q.q)), ilike(auditLog.entityId, like(q.q))) : undefined
  return paged(db.select().from(auditLog).where(where).orderBy(desc(auditLog.id)), where, auditLog, q)
}

export const listStaff = () => db.select().from(profiles).orderBy(asc(profiles.username))

// ---- simple CRUD for customers / enquiries ----------------------------------------------------
async function updateVersioned(table, idValue, version, values, label) {
  ensure(version, 'Missing version')
  const [exists] = await db.select({ id: table.id }).from(table).where(eq(table.id, idValue))
  if (!exists) throw notFound(label)
  const [row] = await db.update(table).set({ ...values, version: sql`${table.version} + 1`, updatedAt: new Date() })
    .where(and(eq(table.id, idValue), eq(table.version, version))).returning()
  if (!row) throw conflict()
  return row
}

export const getCustomer = async idValue => (await db.select().from(customers).where(eq(customers.id, idValue)).limit(1))[0] ?? null
export async function saveCustomer(input, selfId = null) {
  const { id: _i, version, ...values } = input
  if (!selfId) return (await db.insert(customers).values(values).returning())[0]
  return updateVersioned(customers, selfId, version, values, 'Customer')
}
export const deleteCustomer = async idValue => { const c = await getCustomer(idValue); if (!c) throw notFound('Customer'); await db.delete(customers).where(eq(customers.id, idValue)); return c }

export const getEnquiry = async idValue => (await db.select().from(enquiries).where(eq(enquiries.id, idValue)).limit(1))[0] ?? null
export async function saveEnquiry(input, selfId) {
  const { version, ...values } = input
  return updateVersioned(enquiries, selfId, version, values, 'Enquiry')
}
export const deleteEnquiry = async idValue => { const e = await getEnquiry(idValue); if (!e) throw notFound('Enquiry'); await db.delete(enquiries).where(eq(enquiries.id, idValue)); return e }

export async function createPublicEnquiry(input, { ipHash, productId }) {
  const reachType = input.reach.includes('@') ? 'email' : 'phone'
  const [row] = await db.insert(enquiries).values({
    name: input.name, city: input.city, reach: reachType === 'email' ? input.reach.toLowerCase() : input.reach, reachType,
    vehicle: input.vehicle, interest: input.interest, productId, message: input.message, language: input.language,
    source: input.source, ipHash, stage: 'new'
  }).returning()
  return row
}

/** Turn an enquiry into a customer record (reusing an existing customer with the same email/phone). */
export async function customerFromEnquiry(enquiry) {
  const field = enquiry.reachType === 'email' ? 'email' : 'phone'
  const value = field === 'email' ? enquiry.reach.toLowerCase() : enquiry.reach.replace(/[\s().-]/g, '')
  const [existing] = await db.select().from(customers).where(eq(customers[field], value)).limit(1)
  if (existing) return { customer: existing, created: false }
  const [customer] = await db.insert(customers).values({ name: enquiry.name, city: enquiry.city, [field]: value, language: enquiry.language, notes: `Created from enquiry #${enquiry.id}` }).returning()
  return { customer, created: true }
}

// ---- warranties ---------------------------------------------------------------------------------
export const getWarranty = async idValue => (await db.select().from(warranties).where(eq(warranties.id, idValue)).limit(1))[0] ?? null
export async function getWarrantyDetail(idValue) {
  const w = await getWarranty(idValue)
  if (!w) return null
  const [customer] = w.customerId ? await db.select().from(customers).where(eq(customers.id, w.customerId)) : []
  const history = await db.select({ h: warrantyHistory, by: profiles.username }).from(warrantyHistory).leftJoin(profiles, eq(profiles.id, warrantyHistory.changedBy)).where(eq(warrantyHistory.warrantyId, idValue)).orderBy(desc(warrantyHistory.version))
  const emails = await db.select().from(emailLog).where(eq(emailLog.warrantyId, idValue)).orderBy(desc(emailLog.id)).limit(20)
  return { ...w, customer: customer ?? null, history: history.map(r => ({ ...r.h, by: r.by })), emails }
}

const snapshot = w => ({ orderId: w.orderId, serial: w.serial, productId: w.productId, productName: w.productName, customerId: w.customerId, vehicle: w.vehicle, installedOn: w.installedOn, startsOn: w.startsOn, endsOn: w.endsOn, status: w.status, terms: w.terms, notes: w.notes })

export async function saveWarranty(input, actor, selfId = null, { seedSerial, isDemo = false, code } = {}) {
  const [product] = await db.select().from(products).where(eq(products.id, input.productId))
  ensure(product, 'Choose a valid product')
  if (input.customerId) ensure(await getCustomer(input.customerId), 'Choose a valid customer')
  return db.transaction(async tx => {
    const [sameOrder] = await tx.select({ code: warranties.verificationCode }).from(warranties)
      .where(and(eq(warranties.orderId, input.orderId), selfId ? ne(warranties.id, selfId) : undefined)).limit(1)
    const { id: _i, version, ...fields } = input
    if (!selfId) {
      const [row] = await tx.insert(warranties).values({
        ...fields, productName: product.name, serial: seedSerial ?? 'KX-' + token(6), isDemo,
        verificationCode: sameOrder?.code ?? code ?? token(6), createdBy: actor?.id ?? null
      }).returning()
      await tx.insert(warrantyHistory).values({ warrantyId: row.id, version: row.version, snapshot: snapshot(row), changedBy: actor?.id ?? null })
      return row
    }
    ensure(version, 'Missing version')
    const [old] = await tx.select().from(warranties).where(eq(warranties.id, selfId))
    if (!old) throw notFound('Warranty')
    // Moving to a different order must never leak the previous order's code.
    const verificationCode = sameOrder?.code ?? (old.orderId === input.orderId ? old.verificationCode : token(6))
    const [row] = await tx.update(warranties).set({
      ...fields, verificationCode,
      productName: old.productId === input.productId ? old.productName : product.name, // keep the issued name unless the film changes
      version: sql`${warranties.version} + 1`, updatedAt: new Date()
    }).where(and(eq(warranties.id, selfId), eq(warranties.version, version))).returning()
    if (!row) throw conflict()
    await tx.insert(warrantyHistory).values({ warrantyId: row.id, version: row.version, snapshot: snapshot(row), changedBy: actor?.id ?? null })
    return row
  })
}

export const deleteWarranty = async idValue => { const w = await getWarranty(idValue); if (!w) throw notFound('Warranty'); await db.delete(warranties).where(eq(warranties.id, idValue)); return w }

/** Public lookup. Serial alone, or order ID + verification code. */
export async function lookupWarranties({ mode, identifier, code }) {
  const where = mode === 'serial'
    ? eq(warranties.serial, identifier)
    : and(eq(warranties.orderId, identifier), eq(warranties.verificationCode, code ?? '\u0000'))
  return db.select().from(warranties).where(where).orderBy(asc(warranties.id)).limit(20)
}

export async function customerEmailForWarranty(w) {
  if (!w.customerId) return null
  const c = await getCustomer(w.customerId)
  return c?.email ?? null
}

// ---- analytics / dashboard -----------------------------------------------------------------------
export async function recordEvent(event) {
  await db.insert(conversionEvents).values({ event, day: todayIST(), count: 1 })
    .onConflictDoUpdate({ target: [conversionEvents.event, conversionEvents.day], set: { count: sql`${conversionEvents.count} + 1` } })
}

export async function dashboardStats() {
  const today = todayIST()
  const since = addDays(today, -29)
  const [
    [{ newEnquiries }], [{ enquiries30 }], [{ active }], [{ expiring }], [{ published }], [{ customersTotal }], [{ emails30 }], perDay, events, recent, soon, emailStatus
  ] = await Promise.all([
    db.select({ newEnquiries: count() }).from(enquiries).where(eq(enquiries.stage, 'new')),
    db.select({ enquiries30: count() }).from(enquiries).where(gte(enquiries.createdAt, sql`now() - interval '30 days'`)),
    db.select({ active: count() }).from(warranties).where(coverageWhere('active', today)),
    db.select({ expiring: count() }).from(warranties).where(coverageWhere('expiring', today)),
    db.select({ published: count() }).from(products).where(eq(products.state, 'published')),
    db.select({ customersTotal: count() }).from(customers),
    db.select({ emails30: count() }).from(emailLog).where(gte(emailLog.createdAt, sql`now() - interval '30 days'`)),
    db.select({ day: sql`to_char((${enquiries.createdAt} at time zone 'Asia/Kolkata')::date, 'YYYY-MM-DD')`.as('day'), n: count() }).from(enquiries)
      .where(gte(enquiries.createdAt, sql`now() - interval '31 days'`)).groupBy(sql`1`),
    db.select({ event: conversionEvents.event, n: sql`sum(${conversionEvents.count})::int` }).from(conversionEvents).where(gte(conversionEvents.day, since)).groupBy(conversionEvents.event),
    db.select().from(enquiries).orderBy(desc(enquiries.id)).limit(6),
    db.select().from(warranties).where(coverageWhere('expiring', today)).orderBy(asc(warranties.endsOn)).limit(6),
    db.select({ status: emailLog.status, n: count() }).from(emailLog).where(gte(emailLog.createdAt, sql`now() - interval '30 days'`)).groupBy(emailLog.status)
  ])
  const byDay = Object.fromEntries(perDay.map(r => [r.day, Number(r.n)]))
  const series = Array.from({ length: 30 }, (_, i) => { const day = addDays(since, i); return { day, n: byDay[day] ?? 0 } })
  return {
    totals: { newEnquiries, enquiries30, activeWarranties: active, expiringWarranties: expiring, publishedProducts: published, customers: customersTotal, emails30 },
    series, events: Object.fromEntries(events.map(e => [e.event, Number(e.n)])), recent, expiringSoon: soon,
    emailStatus: Object.fromEntries(emailStatus.map(e => [e.status, Number(e.n)]))
  }
}

export async function updateEmailStatusByProviderId(providerId, status, error = null) {
  const rank = { queued: 0, accepted: 1, delayed: 2, delivered: 3, bounced: 4, complained: 5, failed: 5 }
  const [row] = await db.select().from(emailLog).where(eq(emailLog.providerId, providerId)).limit(1)
  if (!row || rank[status] < rank[row.status]) return null
  await db.update(emailLog).set({ status, error, updatedAt: new Date() }).where(eq(emailLog.id, row.id))
  return row
}
