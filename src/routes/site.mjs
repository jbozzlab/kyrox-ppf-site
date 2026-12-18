import { createHmac, timingSafeEqual } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { config } from '../config.mjs'
import { getCatalog, getSettings, lookupWarranties, customerEmailForWarranty, createPublicEnquiry, recordEvent, updateEmailStatusByProviderId } from '../db/repo.mjs'
import { languages, translate } from '../i18n/copy.mjs'
import { coverageStatus } from '../lib/dates.mjs'
import { HttpError, clientIp, ensure, fail, json, mime, readBody, readJson, redirect, respond, serveFile } from '../lib/http.mjs'
import { log } from '../lib/logger.mjs'
import { assertSameOrigin, hashIp, looksLikeBot, rateLimit } from '../lib/security.mjs'
import { lookupInput, parse, publicEnquiry, emailRe } from '../lib/validate.mjs'
import { deliver, enquiryAckEmail, enquiryAlertEmail, looksLikeEmail, warrantyEmail } from '../services/emails.mjs'
import { emailEnabled } from '../services/mailer.mjs'
import { manifest, renderPage, robotsTxt, sitemapXml } from '../views/site.mjs'

// Static files live in public/ so Vercel serves them from its CDN; the Node server serves the same folder elsewhere.
const publicDir = fileURLToPath(new URL('../../public', import.meta.url))
const HTML_CACHE = 'public, max-age=0, must-revalidate'

// ---- pages ------------------------------------------------------------------------------------
function preferredLanguage(req) {
  const header = String(req.headers['accept-language'] || '').toLowerCase()
  for (const part of header.split(',')) {
    const code = part.trim().slice(0, 2)
    if (languages.includes(code)) return code
  }
  return 'en'
}

export async function handlePage(req, res, url) {
  const p = url.pathname
  if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Method not allowed')

  if (p === '/') return redirect(res, `/${preferredLanguage(req)}/`, 302, { Vary: 'Accept-Language', 'Cache-Control': 'private, max-age=0' })
  if (p === '/robots.txt') return respond(req, res, { type: mime.txt, body: robotsTxt(), headers: { 'Cache-Control': 'public, max-age=3600' } })
  if (p === '/manifest.webmanifest') return respond(req, res, { type: mime.webmanifest, body: manifest(), headers: { 'Cache-Control': 'public, max-age=86400' } })
  if (p === '/favicon.ico') return redirect(res, '/assets/mark.svg', 302, { 'Cache-Control': 'public, max-age=86400' })
  if (p === '/sitemap.xml') {
    const films = await getCatalog()
    const lastmod = new Date().toISOString().slice(0, 10)
    return respond(req, res, { type: mime.xml, body: sitemapXml({ films, lastmod }), etag: true, headers: { 'Cache-Control': 'public, max-age=3600' } })
  }

  const asset = p.match(/^\/assets\/((?:admin\/)?[\w-]+\.(css|js|jpg|webp|png|svg))$/)
  if (asset) {
    const long = ['jpg', 'webp', 'png', 'svg'].includes(asset[2])
    const ok = await serveFile(req, res, path.join(publicDir, 'assets', asset[1]), {
      root: path.join(publicDir, 'assets'), cache: long ? 'public, max-age=604800, stale-while-revalidate=86400' : 'public, max-age=300, stale-while-revalidate=86400'
    })
    if (ok) return
  }

  // Trailing-slash canonicalisation so every page has exactly one URL.
  const m = p.match(/^\/(en|ta|hi)(\/.*)?$/)
  if (m) {
    const l = m[1], rest = m[2] ?? ''
    if (rest === '') return redirect(res, `/${l}/`, 301)
    if (rest !== '/' && rest.endsWith('/')) return redirect(res, `/${l}${rest.slice(0, -1)}`, 301)
    const settings = await getSettings()
    const send = (status, args) => respond(req, res, { status, type: mime.html, body: renderPage({ l, settings, ...args }), etag: status === 200, headers: { 'Cache-Control': status === 200 ? HTML_CACHE : 'no-store', 'Content-Language': l } })
    if (rest === '/') return send(200, { kind: 'home', films: await getCatalog() })
    if (rest === '/privacy' || rest === '/terms') return send(200, { kind: rest.slice(1) })
    const prod = rest.match(/^\/products\/([a-z0-9-]{1,60})$/)
    if (prod) {
      const films = await getCatalog()
      const product = films.find(f => f.slug === prod[1])
      if (product) return send(200, { kind: 'product', product, films })
    }
    return send(404, { kind: 'notfound', films: [] })
  }
  const settings = await getSettings()
  return respond(req, res, { status: 404, type: mime.html, body: renderPage({ l: 'en', kind: 'notfound', settings }), headers: { 'Cache-Control': 'no-store' } })
}

// ---- public JSON API ----------------------------------------------------------------------------------
const bad = () => fail(400, 'invalid')

function parsePublic(schema, body) {
  try { return parse(schema, body) } catch { return bad() }
}

/** Shape a warranty for the public lookup response: no internal ids, notes or codes. */
function publicWarranty(w, t, lang) {
  return { product: w.productName, start: w.startsOn, end: w.endsOn, status: t(coverageStatus(w)), terms: w.terms?.[lang] ?? '' }
}

async function findForLookup(input) {
  if (input.mode === 'order') ensure(input.code, 'missing', 400)
  return lookupWarranties({ mode: input.mode, identifier: input.identifier, code: input.code })
}

export async function handlePublicApi(req, res, url, route) {
  const ip = clientIp(req)
  if (route === 'webhooks/resend') return resendWebhook(req, res)

  if (req.method !== 'POST') fail(405, 'Method not allowed')
  assertSameOrigin(req)
  const body = await readJson(req)

  switch (route) {
    case 'event': {
      await rateLimit(`event:${ip}`, config.limits.event)
      ensure(['whatsapp', 'phone'].includes(body.event), 'invalid')
      await recordEvent(body.event)
      return json(req, res, {})
    }

    case 'enquiry': {
      await rateLimit(`enquiry:${ip}`, config.limits.enquiry)
      if (looksLikeBot(body)) return json(req, res, { ok: true }) // silently drop bots
      const input = parsePublic(publicEnquiry, body)
      const films = await getCatalog()
      const product = input.interest ? films.find(f => f.name === input.interest) : null
      const enquiry = await createPublicEnquiry({ ...input, interest: product?.name ?? input.interest.slice(0, 120) }, { ipHash: hashIp(ip), productId: product?.id ?? null })
      await recordEvent('form')
      // Notifications run in the background so the visitor gets an instant response.
      notifyEnquiry(enquiry).catch(e => log.error('enquiry notification failed', { err: e, id: enquiry.id }))
      return json(req, res, { ok: true })
    }

    case 'lookup': {
      await rateLimit(`lookup:${ip}`, config.limits.lookup)
      const input = parsePublic(lookupInput, body)
      const rows = await findForLookup(input)
      if (!rows.length) return json(req, res, { error: 'missing' })
      await recordEvent('warranty_check')
      const t = translate(languages.indexOf(input.language))
      return json(req, res, { results: rows.map(w => publicWarranty(w, t, input.language)) })
    }

    case 'warranty-email': {
      ensure(emailEnabled(), 'error', 503)
      await rateLimit(`wemail:${ip}`, config.limits.emailWarranty)
      const input = parsePublic(lookupInput, body)
      await rateLimit(`wemail-id:${input.identifier}`, 3, 86_400)
      const rows = await findForLookup(input)
      if (!rows.length) return json(req, res, { error: 'missing' })
      const typed = typeof body.to === 'string' ? body.to.trim().toLowerCase() : ''
      let to = typed
      if (typed) ensure(looksLikeEmail(typed), 'invalid')
      else to = await customerEmailForWarranty(rows[0])
      if (!to) return json(req, res, { error: 'no_email' })
      // The order verification code is deliberately NOT included (see warrantyEmail).
      const message = warrantyEmail(rows, input.language, { includeCode: false })
      await deliver({ kind: 'warranty', trigger: 'site', to, language: input.language, message, warrantyId: rows[0].id })
      await recordEvent('warranty_email')
      return json(req, res, { ok: true })
    }

    default:
      return fail(404, 'Not found')
  }
}

async function notifyEnquiry(enquiry) {
  const jobs = []
  if (config.email.enquiryTo.length && emailEnabled()) {
    jobs.push(deliver({ kind: 'enquiry_alert', trigger: 'system', to: config.email.enquiryTo, message: enquiryAlertEmail(enquiry), enquiryId: enquiry.id, swallow: true }))
  }
  if (config.email.autoReply && enquiry.reachType === 'email' && emailRe.test(enquiry.reach) && emailEnabled()) {
    jobs.push(deliver({ kind: 'enquiry_ack', trigger: 'system', to: enquiry.reach, language: enquiry.language, message: enquiryAckEmail(enquiry), enquiryId: enquiry.id, swallow: true }))
  }
  await Promise.all(jobs)
}

// ---- Resend (Svix) webhook: keeps email_log status in sync with real delivery -------------------------
export function verifySvix(headers, raw, secret) {
  const id = headers['svix-id'], ts = headers['svix-timestamp'], sigs = String(headers['svix-signature'] || '')
  if (!id || !ts || !sigs || !secret) return false
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64')
  const expected = createHmac('sha256', key).update(`${id}.${ts}.${raw}`).digest()
  return sigs.split(' ').some(part => {
    const [version, sig] = part.split(',')
    if (version !== 'v1' || !sig) return false
    const given = Buffer.from(sig, 'base64')
    return given.length === expected.length && timingSafeEqual(given, expected)
  })
}

const webhookStatus = { 'email.sent': 'accepted', 'email.delivered': 'delivered', 'email.delivery_delayed': 'delayed', 'email.bounced': 'bounced', 'email.complained': 'complained', 'email.failed': 'failed' }

async function resendWebhook(req, res) {
  if (req.method !== 'POST') fail(405, 'Method not allowed')
  if (!config.email.webhookSecret) fail(503, 'Webhook not configured')
  const raw = (await readBody(req, 100_000)).toString('utf8')
  if (!verifySvix(req.headers, raw, config.email.webhookSecret)) fail(401, 'Bad signature')
  let event
  try { event = JSON.parse(raw) } catch { fail(400, 'Bad payload') }
  const status = webhookStatus[event.type]
  if (status && event.data?.email_id) {
    await updateEmailStatusByProviderId(event.data.email_id, status, event.data.bounce?.message || event.data.failed?.reason || null)
  }
  return json(req, res, { ok: true })
}
