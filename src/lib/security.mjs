import { createHmac } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { config } from '../config.mjs'
import { db } from '../db/client.mjs'
import { rateLimits } from '../db/schema.mjs'
import { HttpError } from './http.mjs'

const supabaseOrigin = config.supabase.url ? new URL(config.supabase.url).origin : ''

/** Content-Security-Policy. Public pages allow Google Analytics; the admin app allows nothing external. */
export function csp(area) {
  const supa = supabaseOrigin ? ' ' + supabaseOrigin : ''
  if (area === 'admin') {
    return `default-src 'self'; img-src 'self' data: blob:${supa}; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`
  }
  const ga = config.analytics.gaId
    ? " https://www.googletagmanager.com"
    : ''
  const gaConnect = config.analytics.gaId
    ? ' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://stats.g.doubleclick.net'
    : ''
  const gaImg = config.analytics.gaId ? ' https://*.google-analytics.com https://*.googletagmanager.com' : ''
  return `default-src 'self'; script-src 'self'${ga}; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:${supa}${gaImg}; connect-src 'self'${gaConnect}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests`
}

export function securityHeaders(res, area = 'site') {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()')
  res.setHeader('Content-Security-Policy', csp(area))
  if (config.secure) res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload')
}

/** Mutating requests must come from our own origin with a JSON body (CSRF defence in depth on top of SameSite cookies). */
export function assertSameOrigin(req, { json = true } = {}) {
  const origin = req.headers.origin
  if (origin !== config.origin) throw new HttpError(403, 'Forbidden origin')
  if (json && !/^application\/json\b/i.test(req.headers['content-type'] || '')) throw new HttpError(415, 'JSON required')
}

export const hashIp = ip => createHmac('sha256', config.appSecret || 'dev-secret').update(String(ip)).digest('hex').slice(0, 24)

/**
 * Fixed-window counter stored in Postgres so limits hold across restarts and multiple instances.
 * Throws 429 when `max` is exceeded within `windowSec`.
 */
export async function rateLimit(key, max, windowSec = 900) {
  const resetAt = new Date(Date.now() + windowSec * 1000)
  const [row] = await db.insert(rateLimits).values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} < now() then excluded.reset_at else ${rateLimits.resetAt} end`
      }
    })
    .returning({ count: rateLimits.count })
  if (row.count > max) throw new HttpError(429, 'limit')
  return row.count
}

/** Light-weight honeypot / bot check: real browsers leave `website` empty. */
export const looksLikeBot = body => typeof body.website === 'string' && body.website.trim() !== ''
