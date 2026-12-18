import { Resend } from 'resend'
import { config, hasEmail } from '../config.mjs'

let client = null
let override = null

/** Test hook / offline demo: replace the Resend transport with a function (message) => ({ id }). */
export const setMailerOverride = fn => { override = fn }

export const emailEnabled = () => !!override || hasEmail()

/**
 * Send one email through Resend. Throws on failure; returns the provider message id.
 * `idempotencyKey` makes retries safe: Resend returns the first result instead of sending twice.
 */
export async function sendMail({ to, subject, html, text, tags = [], idempotencyKey, headers }) {
  const message = {
    from: config.email.from,
    to: Array.isArray(to) ? to : [to],
    subject,
    html,
    text,
    ...(config.email.replyTo ? { replyTo: config.email.replyTo } : {}),
    ...(tags.length ? { tags } : {}),
    ...(headers ? { headers } : {})
  }
  if (override) return override(message)
  if (!hasEmail()) throw new Error('Email is not configured (RESEND_API_KEY / EMAIL_FROM)')
  client ??= new Resend(config.email.resendKey)
  const { data, error } = await client.emails.send(message, idempotencyKey ? { idempotencyKey } : undefined)
  if (error) throw new Error(`Resend: ${error.name || 'error'}: ${error.message}`)
  return { id: data.id }
}
