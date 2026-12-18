// Central, validated configuration. All secrets and URLs come from the environment (.env in development,
// the host's secret manager in production). Nothing here is ever sent to the browser except the public values
// explicitly exposed by the page renderer (GA measurement id, site origin).
const env = process.env

const bool = (v, d = false) => (v === undefined || v === '' ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()))
const int = (v, d) => (Number.isFinite(Number(v)) && v !== undefined && v !== '' ? Number(v) : d)
const list = v => String(v ?? '').split(',').map(s => s.trim()).filter(Boolean)

export const isProd = env.NODE_ENV === 'production'
export const isTest = env.NODE_ENV === 'test'

const port = int(env.PORT, 3000)
const origin = new URL(env.SITE_URL || `http://localhost:${port}`).origin

export const config = {
  env: env.NODE_ENV || 'development',
  isProd,
  isTest,
  port,
  host: env.HOST || (isProd ? '0.0.0.0' : '127.0.0.1'),
  origin,
  secure: origin.startsWith('https:'),
  siteName: env.SITE_NAME || 'Kyrox PPF',
  // Number of reverse-proxy hops in front of the app (0 = none). Used to read the real client IP safely.
  trustProxy: int(env.TRUST_PROXY, 0),
  // Used to hash IP addresses before storing them (privacy friendly abuse tracking).
  appSecret: env.APP_SECRET || '',
  logLevel: env.LOG_LEVEL || (isProd ? 'info' : 'debug'),

  db: {
    url: env.DATABASE_URL || '',
    // 'require' for Supabase. Set DATABASE_SSL=false only for a local Postgres.
    ssl: bool(env.DATABASE_SSL, true),
    poolMax: int(env.DATABASE_POOL_MAX, 10)
  },

  supabase: {
    url: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    anonKey: env.SUPABASE_ANON_KEY || '',
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY || '',
    bucket: env.SUPABASE_STORAGE_BUCKET || 'kyrox-ppf-product-images'
  },

  email: {
    resendKey: env.RESEND_API_KEY || '',
    from: env.EMAIL_FROM || '',
    replyTo: env.EMAIL_REPLY_TO || '',
    // Staff inbox(es) that receive new-enquiry alerts. Comma separated.
    enquiryTo: list(env.ENQUIRY_NOTIFY_TO),
    webhookSecret: env.RESEND_WEBHOOK_SECRET || '',
    // Automatically thank customers who leave an email address in the enquiry form.
    autoReply: bool(env.EMAIL_AUTO_REPLY, true)
  },

  admin: {
    // The Overview dashboard runs ~12 queries per visit. Off by default; set ADMIN_OVERVIEW=true to enable it.
    overview: bool(env.ADMIN_OVERVIEW, false)
  },

  analytics: {
    gaId: env.GA_MEASUREMENT_ID || '',
    gscVerification: env.GOOGLE_SITE_VERIFICATION || '',
    bingVerification: env.BING_SITE_VERIFICATION || ''
  },

  limits: {
    // Per IP, per 15 minutes
    login: int(env.RATE_LIMIT_LOGIN, 10),
    lookup: int(env.RATE_LIMIT_LOOKUP, 30),
    enquiry: int(env.RATE_LIMIT_ENQUIRY, 6),
    event: int(env.RATE_LIMIT_EVENT, 60),
    emailWarranty: int(env.RATE_LIMIT_EMAIL, 5)
  }
}

export const hasSupabase = () => !!(config.supabase.url && config.supabase.anonKey && config.supabase.serviceKey)
export const hasEmail = () => !!(config.email.resendKey && config.email.from)

/** Fail fast in production when something critical is missing. */
export function assertProductionConfig() {
  const problems = []
  if (!config.db.url) problems.push('DATABASE_URL')
  if (!hasSupabase()) problems.push('SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY')
  if (!config.secure) problems.push('SITE_URL must be https://')
  if (config.appSecret.length < 32) problems.push('APP_SECRET (>= 32 chars)')
  if (problems.length) throw new Error('Missing or invalid configuration: ' + problems.join(', '))
  if (!hasEmail()) console.warn('[config] RESEND_API_KEY / EMAIL_FROM not set: emails are disabled')
  if (!config.analytics.gaId) console.warn('[config] GA_MEASUREMENT_ID not set: Google Analytics is disabled')
}
