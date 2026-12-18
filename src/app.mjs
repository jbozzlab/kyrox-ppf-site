import { randomUUID } from 'node:crypto'
import { assertProductionConfig, config } from './config.mjs'
import { connectDb, pingDb } from './db/client.mjs'
import { HttpError, json, mime, respond, clientIp } from './lib/http.mjs'
import { log } from './lib/logger.mjs'
import { securityHeaders } from './lib/security.mjs'
import { handleAdminApi } from './routes/admin.mjs'
import { handlePage, handlePublicApi } from './routes/site.mjs'
import { adminShell } from './views/admin.mjs'

const isAdminApi = p => p.startsWith('/api/admin/') || p.startsWith('/api/auth/')

export async function handle(req, res) {
  const started = Date.now()
  const id = randomUUID().slice(0, 8)
  res.setHeader('X-Request-Id', id)
  let url
  try { url = new URL(req.url, config.origin) } catch { res.writeHead(400); return res.end() }
  const p = url.pathname
  const area = p.startsWith('/admin') || isAdminApi(p) ? 'admin' : 'site'
  securityHeaders(res, area)
  if (area === 'admin' || p.startsWith('/api/') || p === '/healthz') res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')

  try {
    if (p === '/healthz') return json(req, res, { ok: true })
    if (p === '/readyz') { await pingDb(); return json(req, res, { ok: true, db: true }) }

    if (p === '/admin' || p.startsWith('/admin/')) {
      if (p !== '/admin' && !['GET', 'HEAD'].includes(req.method)) throw new HttpError(405, 'Method not allowed')
      return await respond(req, res, { type: mime.html, body: adminShell(), headers: { 'Cache-Control': 'no-store' } })
    }
    if (isAdminApi(p)) return await handleAdminApi(req, res, url)
    if (p.startsWith('/api/')) return await handlePublicApi(req, res, url, p.slice(5))
    return await handlePage(req, res, url)
  } catch (e) {
    if (res.headersSent) { res.end(); return }
    const status = e instanceof HttpError ? e.status : Number(e.status) || 500
    if (status >= 500) log.error('request failed', { err: e, id, method: req.method, path: p })
    const message = status >= 500 && !(e instanceof HttpError) ? 'error' : e.message
    if (p.startsWith('/api/') || status === 405) return json(req, res, { error: status >= 500 && !e.status ? 'error' : message }, status, e.status === 429 ? { 'Retry-After': '900' } : {})
    return respond(req, res, { status, type: mime.html, body: `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Error</title><body style="font-family:sans-serif;background:#0c0d0f;color:#fff;padding:12vh 8vw"><h1>${status}</h1><p>Something went wrong. Please try again.</p><p><a style="color:#ff6828" href="/">Home</a></p>`, headers: { 'Cache-Control': 'no-store' } })
  } finally {
    if (config.logLevel === 'debug' || res.statusCode >= 500) log[res.statusCode >= 500 ? 'error' : 'debug']('request', { id, method: req.method, path: p, status: res.statusCode, ms: Date.now() - started, ip: clientIp(req) })
  }
}

// ---- Vercel / serverless entry point ------------------------------------------------------------
// The default export is what Vercel (and any host that imports this file) calls for every request.
// The database connection is created once per warm instance, on first use.
let ready = null
const ensureReady = () => (ready ??= (async () => {
  if (config.isProd) assertProductionConfig()
  await connectDb()
})().catch(e => { ready = null; throw e }))

export default async function handler(req, res) {
  try { await ensureReady() } catch (e) {
    log.error('startup failed', { err: e })
    res.writeHead(503, { 'Content-Type': 'text/plain', 'Retry-After': '5' })
    return res.end('Service temporarily unavailable')
  }
  return handle(req, res)
}
