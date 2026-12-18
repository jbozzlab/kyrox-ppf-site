import { eq } from 'drizzle-orm'
import { config } from '../config.mjs'
import { db } from '../db/client.mjs'
import { emailLog } from '../db/schema.mjs'
import { languages, translate } from '../i18n/copy.mjs'
import { coverageStatus, fmtDate } from '../lib/dates.mjs'
import { esc } from '../lib/html.mjs'
import { log } from '../lib/logger.mjs'
import { sendMail, emailEnabled } from './mailer.mjs'

const BRAND = '#ff6828'

/** Shared branded, mobile friendly HTML shell. Inline styles only: email clients ignore stylesheets. */
function shell({ lang, preheader, title, bodyHtml, footer }) {
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,'Noto Sans Tamil','Noto Sans Devanagari',Helvetica,sans-serif;color:#1f2328">
<span style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e5e7eb">
<tr><td style="background:#0c0d0f;padding:22px 28px"><span style="font-size:22px;font-weight:700;letter-spacing:.14em;color:#ffffff">KYROX <span style="color:${BRAND}">PPF</span></span></td></tr>
<tr><td style="height:4px;background:${BRAND};line-height:4px;font-size:0">&nbsp;</td></tr>
<tr><td style="padding:28px">${bodyHtml}</td></tr>
<tr><td style="padding:18px 28px;background:#fafafa;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.6;color:#6b7280">${esc(footer)}<br><a href="${esc(config.origin)}/${lang}/" style="color:#6b7280">${esc(config.origin.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`
}

const row = (label, value) => `<tr><td style="padding:9px 0;border-bottom:1px solid #eef0f2;color:#6b7280;font-size:13px;width:38%;vertical-align:top">${esc(label)}</td><td style="padding:9px 0;border-bottom:1px solid #eef0f2;font-size:14px;font-weight:600;vertical-align:top">${esc(value)}</td></tr>`

/**
 * Warranty details email for one or more films (an order can contain several).
 * `includeCode` is false for emails triggered from the public site: the order verification code is the secret that
 * protects the other films on the same order, so it is only ever emailed by staff.
 */
export function warrantyEmail(list, lang = 'en', { includeCode = false, customerName = '' } = {}) {
  const ws = Array.isArray(list) ? list : [list]
  if (!languages.includes(lang)) lang = 'en'
  const t = translate(languages.indexOf(lang))
  const blocks = ws.map(w => {
    const status = coverageStatus(w)
    const terms = (w.terms && w.terms[lang]) || ''
    const rows = [
      [t('cover'), w.productName + ' · ' + t(status)],
      [t('serial'), w.serial],
      [t('order'), w.orderId],
      ...(includeCode ? [[t('code'), w.verificationCode]] : []),
      ...(w.vehicle ? [[t('vehicle'), w.vehicle]] : []),
      [t('installedOn'), fmtDate(w.installedOn, lang)],
      [t('dates'), `${fmtDate(w.startsOn, lang)} – ${fmtDate(w.endsOn, lang)}`]
    ]
    return { w, status, terms, rows }
  })
  const first = ws[0]
  const subject = `${t('mailSubject')} · ${ws.length > 1 ? first.orderId : first.serial}`
  const html = shell({
    lang, title: subject, preheader: blocks.map(b => `${b.w.productName} · ${t(b.status)}`).join(' / '), footer: t('mailFooter'),
    bodyHtml: `<h1 style="margin:0 0 6px;font-size:20px">${esc(t('greeting'))}${customerName ? ' ' + esc(customerName) : ''},</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151">${esc(t('mailIntro'))}</p>` +
      blocks.map(b => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${BRAND};margin-bottom:6px">${b.rows.map(r => row(...r)).join('')}</table>
${b.terms ? `<h2 style="margin:18px 0 8px;font-size:15px">${esc(t('terms'))}</h2><p style="margin:0 0 22px;font-size:14px;line-height:1.7;color:#374151;white-space:pre-line">${esc(b.terms)}</p>` : '<div style="height:18px"></div>'}`).join('') +
      `<p style="margin:10px 0 0;font-size:13px;line-height:1.6;color:#6b7280">${esc(t('mailKeep'))}</p>`
  })
  const text = [subject, '', ...blocks.flatMap(b => [...b.rows.map(([k, v]) => `${k}: ${v}`), b.terms ? `\n${t('terms')}:\n${b.terms}\n` : '']), t('mailKeep')].join('\n')
  return { subject, html, text }
}

export function enquiryAckEmail(enquiry) {
  const lang = languages.includes(enquiry.language) ? enquiry.language : 'en'
  const t = translate(languages.indexOf(lang))
  const subject = t('ackSubject')
  const html = shell({
    lang, title: subject, preheader: t('ackBody'), footer: t('mailFooter'),
    bodyHtml: `<h1 style="margin:0 0 10px;font-size:20px">${esc(t('greeting'))} ${esc(enquiry.name)},</h1>
<p style="margin:0 0 18px;font-size:15px;line-height:1.6;color:#374151">${esc(t('ackBody'))}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${BRAND}">${[
      [t('city'), enquiry.city], [t('vehicle'), enquiry.vehicle], ...(enquiry.interest ? [[t('interest'), enquiry.interest]] : [])
    ].map(r => row(...r)).join('')}</table>`
  })
  return { subject, html, text: `${subject}\n\n${t('ackBody')}\n\n${t('city')}: ${enquiry.city}\n${t('vehicle')}: ${enquiry.vehicle}` }
}

export function enquiryAlertEmail(enquiry) {
  const subject = `New enquiry #${enquiry.id}: ${enquiry.name} (${enquiry.city})`
  const rows = [['Name', enquiry.name], ['City', enquiry.city], ['Contact', enquiry.reach], ['Vehicle', enquiry.vehicle], ['Film', enquiry.interest || '—'], ['Language', enquiry.language], ['Message', enquiry.message || '—']]
  const link = `${config.origin}/admin#/enquiries/${enquiry.id}`
  const html = shell({
    lang: 'en', title: subject, preheader: `${enquiry.name} · ${enquiry.city} · ${enquiry.vehicle}`, footer: 'Internal notification for the Kyrox PPF team.',
    bodyHtml: `<h1 style="margin:0 0 14px;font-size:20px">New website enquiry</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${BRAND}">${rows.map(r => row(...r)).join('')}</table>
<p style="margin:24px 0 0"><a href="${esc(link)}" style="display:inline-block;background:${BRAND};color:#110d09;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:6px">Open in dashboard</a></p>`
  })
  return { subject, html, text: `${subject}\n\n${rows.map(([k, v]) => `${k}: ${v}`).join('\n')}\n\n${link}` }
}

/**
 * Send an email and record the attempt in email_log (queued -> accepted | failed).
 * Never throws for provider failures when `swallow` is true (used for background notifications).
 */
export async function deliver({ kind, trigger = 'system', to, language = 'en', message, warrantyId = null, enquiryId = null, sentBy = null, swallow = false }) {
  const [row] = await db.insert(emailLog).values({
    kind, trigger, toEmail: to, language, subject: message.subject, warrantyId, enquiryId, sentBy, status: 'queued'
  }).returning()
  try {
    if (!emailEnabled()) throw new Error('Email is not configured')
    const result = await sendMail({
      to, subject: message.subject, html: message.html, text: message.text,
      tags: [{ name: 'kind', value: kind }, { name: 'log_id', value: String(row.id) }],
      idempotencyKey: `kyrox-${kind}-${row.id}`
    })
    const [done] = await db.update(emailLog).set({ status: 'accepted', providerId: result.id, updatedAt: new Date() }).where(eq(emailLog.id, row.id)).returning()
    return done
  } catch (e) {
    log.warn('email failed', { err: e, kind, logId: row.id })
    const [failed] = await db.update(emailLog).set({ status: 'failed', error: String(e.message).slice(0, 500), updatedAt: new Date() }).where(eq(emailLog.id, row.id)).returning()
    if (swallow) return failed
    throw Object.assign(new Error('Email could not be sent: ' + e.message), { status: 502, log: failed })
  }
}

export const looksLikeEmail = s => typeof s === 'string' && s.length <= 254 && /^[^\s@,<>]+@[^\s@,<>]+\.[^\s@,<>]{2,}$/.test(s)
export const maskEmail = e => e.replace(/^(.).*(@.*)$/, (_, a, b) => a + '***' + b)
