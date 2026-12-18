// Load (or preview / remove) realistic South Indian sample data.
//   node --env-file=.env scripts/seed-sample.mjs            preview only, writes nothing
//   node --env-file=.env scripts/seed-sample.mjs --apply    insert into the database in .env
//   node --env-file=.env scripts/seed-sample.mjs --remove   delete only the rows this script created
// No emails are sent and no staff accounts are touched.
import { eq, inArray, like } from 'drizzle-orm'
import { addDays, todayIST } from '../src/lib/dates.mjs'
import { closeDb, connectDb, db } from '../src/db/client.mjs'
import * as repo from '../src/db/repo.mjs'
import { customers as customersT, enquiries as enquiriesT, products as productsT, profiles, warranties as warrantiesT } from '../src/db/schema.mjs'
import * as data from './sample-data.mjs'

const args = new Set(process.argv.slice(2))
const apply = args.has('--apply'), remove = args.has('--remove')
const slugs = data.products.map(p => p.slug)

const istDate = (daysAgo, hour) => {
  const base = Date.parse(addDays(todayIST(), -daysAgo) + 'T00:00:00Z') // midnight UTC of the IST day
  return new Date(base + (hour * 60 - 330) * 60_000 + ((hour * 7 + daysAgo * 13) % 50) * 60_000)
}

function preview() {
  console.log(`\nPRODUCTS (${data.products.length})`)
  console.table(data.products.map(p => ({ name: p.name, slug: p.slug, microns: p.microns, finish_en: p.i18n.en.finish, finish_ta: p.i18n.ta.finish, finish_hi: p.i18n.hi.finish })))
  console.log(`CUSTOMERS (${data.customers.length})`)
  console.table(data.customers.map(c => ({ name: c.name, city: c.city, email: c.email ?? '', phone: c.phone ?? '', lang: c.language })))
  console.log(`WARRANTIES (${data.warranties.length})`)
  const byCust = Object.fromEntries(data.customers.map(c => [c.key, c.name]))
  console.table(data.warranties.flatMap(w => w.films.map(([slug, serial]) => ({ order: w.order, serial, film: slug, customer: byCust[w.customer], vehicle: w.vehicle, installed: w.installed, ends: w.end, status: w.status ?? 'issued' }))))
  console.log(`ENQUIRIES (${data.enquiries.length})`)
  console.table(data.enquiries.map(e => ({ days_ago: e.daysAgo, stage: e.stage, name: e.name, city: e.city, vehicle: e.vehicle, lang: e.language, message: e.message.slice(0, 60) })))
}

if (!apply && !remove) { preview(); console.log('\nPreview only. Nothing was written. Re-run with --apply to insert.'); process.exit(0) }

await connectDb()

if (remove) {
  const ids = (await db.select({ id: customersT.id }).from(customersT).where(like(customersT.notes, `${data.TAG}%`))).map(r => r.id)
  const serials = data.warranties.flatMap(x => x.films.map(f => f[1]))
  const d1 = await db.delete(warrantiesT).where(inArray(warrantiesT.serial, serials)).returning({ id: warrantiesT.id })
  const d2 = ids.length ? await db.delete(customersT).where(inArray(customersT.id, ids)).returning({ id: customersT.id }) : []
  const d3 = await db.delete(enquiriesT).where(eq(enquiriesT.ipHash, 'sample')).returning({ id: enquiriesT.id })
  const d4 = await db.delete(productsT).where(inArray(productsT.slug, slugs)).returning({ id: productsT.id })
  repo.invalidateCache()
  console.log(`Removed ${d1.length} warranties, ${d2.length} customers, ${d3.length} enquiries, ${d4.length} products.`)
  await closeDb(); process.exit(0)
}

// ---- apply ---------------------------------------------------------------------------------------------
const existing = await db.select({ id: customersT.id }).from(customersT).where(like(customersT.notes, `${data.TAG}%`)).limit(1)
if (existing.length && !args.has('--force')) { console.error('Sample data is already loaded. Use --remove first (or --force to add again).'); await closeDb(); process.exit(1) }

const staff = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.active, true))
const bySlug = {}
for (const p of data.products) {
  const [found] = await db.select().from(productsT).where(eq(productsT.slug, p.slug))
  bySlug[p.slug] = found ?? await repo.saveProduct({ name: p.name, slug: p.slug, state: 'published', imageUrl: p.image, imagePath: null, microns: p.microns, sortOrder: p.sortOrder, i18n: p.i18n })
}
console.log(`Products ready: ${data.products.length}`)

const custByKey = {}
for (const c of data.customers) custByKey[c.key] = await repo.saveCustomer({ name: c.name, city: c.city, email: c.email, phone: c.phone, language: c.language, notes: `${data.TAG} Demo customer` })
console.log(`Customers added: ${data.customers.length}`)

let issued = 0
for (const w of data.warranties) {
  const customer = custByKey[w.customer]
  for (const [slug, serial] of w.films) {
    const product = bySlug[slug]
    const row = await repo.saveWarranty({
      orderId: w.order, productId: product.id, customerId: customer.id, vehicle: w.vehicle, installedOn: w.installed, startsOn: w.start, endsOn: w.end,
      status: w.status ?? 'issued', terms: Object.fromEntries(['en', 'ta', 'hi'].map(l => [l, data.products.find(p => p.slug === slug).i18n[l].terms])), notes: w.notes ?? `${data.TAG}`
    }, null, null, { seedSerial: serial, isDemo: true })
    await db.update(warrantiesT).set({ createdAt: new Date(w.installed + 'T05:30:00Z'), updatedAt: new Date(w.installed + 'T05:30:00Z') }).where(eq(warrantiesT.id, row.id))
    issued++
  }
}
console.log(`Warranties issued: ${issued}`)

let n = 0
for (const e of data.enquiries) {
  const at = istDate(e.daysAgo, e.hour)
  await db.insert(enquiriesT).values({
    name: e.name, city: e.city, reach: e.reach, reachType: e.reach.includes('@') ? 'email' : 'phone', vehicle: e.vehicle, interest: e.interest,
    productId: e.interest ? bySlug[slugs.find(s => data.products.find(p => p.slug === s).name === e.interest)]?.id ?? null : null,
    message: e.message, language: e.language, stage: e.stage, notes: e.notes ?? '', source: e.source, ipHash: 'sample',
    assignedTo: e.stage === 'new' || e.stage === 'spam' || !staff.length ? null : staff[n % staff.length].id, createdAt: at, updatedAt: at
  })
  n++
}
console.log(`Enquiries added: ${n}`)
repo.invalidateCache()
await closeDb()
console.log('\nDone. Open the dashboard to review. Remove everything again with: node --env-file=.env scripts/seed-sample.mjs --remove')
