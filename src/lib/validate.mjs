import { z } from 'zod'
import { HttpError } from './http.mjs'
import { isValidDate } from './dates.mjs'
import { languages } from '../i18n/copy.mjs'

/** Parse with a zod schema; the first problem becomes a friendly 400 error. */
export function parse(schema, data) {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const issue = result.error.issues[0]
  const where = issue.path.length ? issue.path.join('.') + ': ' : ''
  throw new HttpError(400, where + issue.message)
}

const clean = (s, max) => s.trim().replace(/\u0000/g, '').slice(0, max + 1)

export const text = (label, max = 180) => z.string({ error: `${label} is required` })
  .transform(s => clean(s, max)).pipe(z.string().min(1, `${label} is required`).max(max, `${label} is too long`))
export const optText = (max = 180) => z.preprocess(v => v ?? '', z.string().transform(s => clean(s, max)).pipe(z.string().max(max, 'Text is too long')))
export const lang = z.enum(languages, { error: 'Unknown language' })
export const id = z.coerce.number().int().positive()
export const optId = z.preprocess(v => (v === '' || v == null ? null : v), id.nullable())
export const version = z.coerce.number().int().positive().optional()
export const dateStr = z.string({ error: 'Date is required' }).refine(isValidDate, 'Enter a valid date (YYYY-MM-DD)')

export const emailRe = /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]{2,}$/
export const email = z.string().trim().toLowerCase().max(254).regex(emailRe, 'Enter a valid email address')
export const optEmail = z.preprocess(v => (v === '' || v == null ? null : v), email.nullable())

/** Strip spaces, dashes and brackets. Accepts 10-15 digits with an optional leading +. */
export const normalizePhone = s => String(s).replace(/[\s().-]/g, '')
export const phoneRe = /^\+?[1-9]\d{9,14}$/
export const phone = z.string().transform(normalizePhone).pipe(z.string().regex(phoneRe, 'Enter a valid phone number, with country code if outside India'))
export const optPhone = z.preprocess(v => (v === '' || v == null ? null : v), phone.nullable())
/** Numbers used for wa.me links must include the country code. */
export const intlPhone = z.string().transform(normalizePhone).pipe(z.string().regex(/^\+[1-9]\d{9,14}$/, 'Include + and the country code (e.g. +91...)'))
export const optIntlPhone = z.preprocess(v => v ?? '', z.union([z.literal(''), intlPhone]))

export const optUrl = z.preprocess(v => v ?? '', z.union([z.literal(''), z.string().trim().max(300).regex(/^https:\/\/[^\s]+$/, 'Use a full https:// link')]))

const perLang = shape => z.object({ en: shape, ta: shape, hi: shape })

// ---------------------------------------------------------------------------------------------
export const slugify = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

const translation = z.object({
  finish: optText(120), alt: optText(180), summary: optText(120), features: optText(4000), terms: optText(4000)
})

export const productInput = z.object({
  id: id.optional(),
  version,
  name: text('Name', 80),
  slug: optText(60),
  state: z.enum(['draft', 'published', 'archived']),
  imageUrl: text('Image', 600),
  imagePath: z.preprocess(v => v || null, z.string().max(300).nullable()),
  microns: z.coerce.number({ error: 'Thickness must be a number' }).int().min(1, 'Thickness must be at least 1 μm').max(9999),
  sortOrder: z.coerce.number().int().min(-9999).max(9999).default(0),
  i18n: perLang(translation)
}).superRefine((p, ctx) => {
  if (p.state !== 'published') return
  for (const l of languages) for (const k of ['finish', 'alt', 'summary', 'features', 'terms']) {
    if (!p.i18n[l][k]) ctx.addIssue({ code: 'custom', path: ['i18n', l, k], message: `Required before publishing (${l.toUpperCase()} ${k})` })
  }
})

export const customerInput = z.object({
  id: id.optional(),
  version,
  name: text('Name', 120),
  city: optText(120),
  email: optEmail,
  phone: optPhone,
  language: lang.default('en'),
  notes: optText(4000)
}).refine(c => c.email || c.phone, { message: 'Provide a phone number or an email address', path: ['phone'] })

export const enquiryInput = z.object({
  version,
  name: text('Name', 120),
  city: text('City', 120),
  reach: text('Contact', 180),
  vehicle: text('Vehicle', 120),
  interest: optText(120),
  message: optText(1500),
  stage: z.enum(['new', 'contacted', 'qualified', 'closed', 'spam']),
  notes: optText(4000),
  assignedTo: z.preprocess(v => v || null, z.string().uuid().nullable())
})

export const publicEnquiry = z.object({
  language: lang,
  name: text('Name', 120),
  city: text('City', 120),
  reach: text('Contact', 180),
  vehicle: text('Vehicle', 120),
  interest: optText(120),
  message: optText(1500),
  website: z.string().optional(), // honeypot
  source: optText(80)
}).superRefine((e, ctx) => {
  const asPhone = normalizePhone(e.reach)
  if (!emailRe.test(e.reach) && !phoneRe.test(asPhone)) ctx.addIssue({ code: 'custom', path: ['reach'], message: 'invalid' })
})

export const warrantyInput = z.object({
  id: id.optional(),
  version,
  orderId: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,64}$/, 'Order ID: 2-64 letters, numbers, - or _'),
  productId: id,
  customerId: optId,
  vehicle: optText(120),
  installedOn: dateStr,
  startsOn: dateStr,
  endsOn: dateStr,
  status: z.enum(['issued', 'revoked']).default('issued'),
  terms: perLang(text('Terms', 4000)),
  notes: optText(4000)
}).superRefine((w, ctx) => {
  if (!(w.installedOn <= w.startsOn && w.startsOn <= w.endsOn)) {
    ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'Check dates: installed ≤ coverage start ≤ coverage end' })
  }
})

export const settingsInput = z.object({
  whatsapp: optIntlPhone,
  phone: optIntlPhone,
  email: z.preprocess(v => v ?? '', z.union([z.literal(''), email])),
  instagram: optUrl, facebook: optUrl, youtube: optUrl,
  street: optText(160), city: optText(80), region: optText(80), postcode: optText(12), hours: optText(200),
  area: perLang(optText(1500)),
  privacy: perLang(optText(8000)),
  terms: perLang(optText(8000))
})

export const lookupInput = z.object({
  language: lang,
  mode: z.enum(['serial', 'order']),
  identifier: z.string().trim().toUpperCase().min(2).max(64),
  code: z.string().trim().toUpperCase().max(32).optional()
})

export const staffCreate = z.object({
  username: z.string().trim().toLowerCase(),
  email: z.string().trim().toLowerCase(),
  fullName: optText(120),
  role: z.enum(['super_admin', 'admin', 'staff']),
  password: z.string()
})

export const listQuery = q => ({
  q: String(q.get('q') ?? '').trim().slice(0, 100),
  page: Math.max(1, parseInt(q.get('page') ?? '1', 10) || 1),
  pageSize: Math.min(100, Math.max(5, parseInt(q.get('pageSize') ?? '20', 10) || 20)),
  filter: String(q.get('filter') ?? ''),
  sort: String(q.get('sort') ?? '')
})
