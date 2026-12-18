import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { brotliCompress, gzip, constants } from 'node:zlib'
import { promisify } from 'node:util'
import path from 'node:path'
import { config } from '../config.mjs'

const brotli = promisify(brotliCompress)
const gz = promisify(gzip)

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message)
    this.status = status
    this.extra = extra
  }
}
export const fail = (status, message, extra) => { throw new HttpError(status, message, extra) }
export const ensure = (cond, message = 'Invalid request', status = 400) => { if (!cond) throw new HttpError(status, message) }

export const mime = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', xml: 'application/xml; charset=utf-8', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8',
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', ico: 'image/x-icon', webmanifest: 'application/manifest+json'
}
const compressible = /^(text\/|application\/(json|xml|manifest\+json)|image\/svg)/

/** Choose brotli / gzip when the client supports it and the body is worth compressing. */
async function encode(body, type, acceptEncoding = '') {
  if (!compressible.test(type) || body.length < 1024) return { body }
  if (/\bbr\b/.test(acceptEncoding)) {
    return { body: await brotli(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }), encoding: 'br' }
  }
  if (/\bgzip\b/.test(acceptEncoding)) return { body: await gz(body, { level: 6 }), encoding: 'gzip' }
  return { body }
}

/**
 * Send a response. Strings/objects are encoded, compressed and given a strong ETag so repeat
 * visits (and crawlers) get cheap 304 responses.
 */
export async function respond(req, res, { status = 200, type = mime.json, body = '', headers = {}, etag = false }) {
  if (type === mime.json && typeof body !== 'string' && !Buffer.isBuffer(body)) body = JSON.stringify(body)
  let buf = Buffer.isBuffer(body) ? body : Buffer.from(body)
  const h = { 'Content-Type': type, Vary: 'Accept-Encoding', ...headers }
  if (etag && status === 200) {
    const tag = '"' + createHash('sha1').update(buf).digest('base64url').slice(0, 27) + '"'
    h.ETag = tag
    if (req.headers['if-none-match'] === tag) {
      res.writeHead(304, h)
      return res.end()
    }
  }
  const enc = await encode(buf, type, req.headers['accept-encoding'])
  buf = enc.body
  if (enc.encoding) h['Content-Encoding'] = enc.encoding
  h['Content-Length'] = buf.length
  res.writeHead(status, h)
  res.end(req.method === 'HEAD' ? undefined : buf)
}

export const json = (req, res, data, status = 200, headers = {}) => respond(req, res, { status, type: mime.json, body: JSON.stringify(data), headers: { 'Cache-Control': 'no-store', ...headers } })
export const redirect = (res, location, status = 302, headers = {}) => { res.writeHead(status, { Location: location, ...headers }); res.end() }

/** Read a request body with a hard size limit. */
export async function readBody(req, limit = 75_000) {
  const declared = Number(req.headers['content-length'] || 0)
  if (declared > limit) fail(413, 'Request too large')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) fail(413, 'Request too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function readJson(req, limit) {
  const raw = await readBody(req, limit)
  if (!raw.length) return {}
  try {
    const value = JSON.parse(raw.toString('utf8'))
    ensure(value && typeof value === 'object' && !Array.isArray(value), 'Invalid JSON body')
    return value
  } catch (e) {
    if (e instanceof HttpError) throw e
    return fail(400, 'Invalid JSON body')
  }
}

export function parseCookies(header = '') {
  const out = {}
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

export function cookie(name, value, { maxAge, httpOnly = true, sameSite = 'Strict' } = {}) {
  return `${name}=${encodeURIComponent(value)}; Path=/; ${httpOnly ? 'HttpOnly; ' : ''}SameSite=${sameSite}` +
    (maxAge !== undefined ? `; Max-Age=${maxAge}` : '') + (config.secure ? '; Secure' : '')
}

/** Real client address, honouring the configured number of trusted proxy hops. */
export function clientIp(req) {
  const socket = req.socket?.remoteAddress || ''
  if (!config.trustProxy) return socket
  const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean)
  return chain[chain.length - config.trustProxy] || req.headers['x-real-ip'] || socket
}

// ---- static files ----------------------------------------------------------------------------
const fileCache = new Map()
export async function serveFile(req, res, absPath, { cache = 'public, max-age=86400', root } = {}) {
  const resolved = path.resolve(absPath)
  if (root && !resolved.startsWith(path.resolve(root) + path.sep)) return false
  let info
  try { info = await stat(resolved) } catch { return false }
  if (!info.isFile()) return false
  const key = resolved
  let cached = fileCache.get(key)
  if (!cached || cached.mtime !== info.mtimeMs) {
    cached = { mtime: info.mtimeMs, body: await readFile(resolved) }
    fileCache.set(key, cached)
  }
  const ext = path.extname(resolved).slice(1).toLowerCase()
  await respond(req, res, { type: mime[ext] || 'application/octet-stream', body: cached.body, etag: true, headers: { 'Cache-Control': cache } })
  return true
}
