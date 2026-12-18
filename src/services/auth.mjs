import { createHash } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { db } from '../db/client.mjs'
import { profiles } from '../db/schema.mjs'
import { HttpError, cookie, parseCookies, ensure } from '../lib/http.mjs'
import { supabaseAdmin, supabaseAnon } from './supabase.mjs'

export const ACCESS_COOKIE = 'kx_at'
export const REFRESH_COOKIE = 'kx_rt'
const REFRESH_MAX_AGE = 60 * 60 * 24 * 7
export const MIN_PASSWORD = 12

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/
export const ROLES = ['super_admin', 'admin', 'staff']

// What each role may do. The server enforces this on every admin request.
const matrix = {
  super_admin: new Set(['*']),
  admin: new Set(['read', 'enquiries:write', 'customers:write', 'warranties:write', 'warranties:send', 'products:write', 'delete', 'settings:write', 'emails:read', 'audit:read', 'export']),
  staff: new Set(['read', 'enquiries:write', 'customers:write', 'warranties:write', 'warranties:send', 'emails:read', 'export'])
}
export const can = (profile, action) => !!profile && (matrix[profile.role].has('*') || matrix[profile.role].has(action))
export const requirePermission = (profile, action) => { if (!can(profile, action)) throw new HttpError(403, 'You do not have permission to do that') }

const publicProfile = p => ({ id: p.id, username: p.username, email: p.email, fullName: p.fullName, role: p.role, active: p.active, lastLoginAt: p.lastLoginAt, createdAt: p.createdAt })
export { publicProfile }

export async function findProfileByLogin(login) {
  const value = String(login).trim().toLowerCase()
  const where = value.includes('@') ? sql`lower(${profiles.email}) = ${value}` : sql`lower(${profiles.username}) = ${value}`
  const [row] = await db.select().from(profiles).where(where).limit(1)
  return row ?? null
}
export const findProfile = async id => (await db.select().from(profiles).where(eq(profiles.id, id)).limit(1))[0] ?? null

/** Username + password sign in, backed by Supabase Auth (email/password). */
export async function login(username, password) {
  ensure(typeof username === 'string' && typeof password === 'string' && username.length <= 254 && password.length <= 256, 'Enter your username and password')
  const profile = await findProfileByLogin(username)
  const deny = () => new HttpError(401, 'Incorrect username or password')
  if (!profile || !profile.active) throw deny()
  const { data, error } = await supabaseAnon().auth.signInWithPassword({ email: profile.email, password })
  if (error || !data?.session) throw deny()
  await db.update(profiles).set({ lastLoginAt: new Date() }).where(eq(profiles.id, profile.id))
  return { session: data.session, profile }
}

export function sessionCookies(session) {
  return [
    cookie(ACCESS_COOKIE, session.access_token, { maxAge: Math.max(60, session.expires_in ?? 3600) }),
    cookie(REFRESH_COOKIE, session.refresh_token, { maxAge: REFRESH_MAX_AGE })
  ]
}
export const clearCookies = () => [cookie(ACCESS_COOKIE, '', { maxAge: 0 }), cookie(REFRESH_COOKIE, '', { maxAge: 0 })]

// Short in-memory cache so we do not call Supabase on every single admin API request.
const verified = new Map()
const digest = token => createHash('sha256').update(token).digest('hex')
setInterval(() => { const now = Date.now(); for (const [k, v] of verified) if (v.until < now) verified.delete(k) }, 60_000).unref()

async function userIdForToken(token) {
  const key = digest(token)
  const hit = verified.get(key)
  if (hit && hit.until > Date.now()) return hit.id
  const { data, error } = await supabaseAdmin().auth.getUser(token)
  if (error || !data?.user) return null
  verified.set(key, { id: data.user.id, until: Date.now() + 30_000 })
  return data.user.id
}

/**
 * Resolve the signed-in staff member for a request, silently refreshing an expired access token.
 * Returns the profile row or null. Sets new cookies on `res` after a refresh.
 */
export async function authenticate(req, res) {
  const jar = parseCookies(req.headers.cookie)
  let id = jar[ACCESS_COOKIE] ? await userIdForToken(jar[ACCESS_COOKIE]) : null
  if (!id && jar[REFRESH_COOKIE]) {
    const { data, error } = await supabaseAnon().auth.refreshSession({ refresh_token: jar[REFRESH_COOKIE] })
    if (!error && data?.session) {
      res.setHeader('Set-Cookie', sessionCookies(data.session))
      id = data.user?.id ?? (await userIdForToken(data.session.access_token))
    }
  }
  if (!id) return null
  const profile = await findProfile(id)
  return profile?.active ? profile : null
}

export async function logout(req) {
  const token = parseCookies(req.headers.cookie)[ACCESS_COOKIE]
  if (token) {
    verified.delete(digest(token))
    await supabaseAdmin().auth.admin.signOut(token).catch(() => {})
  }
}

// ---- user administration (super admins) -----------------------------------------------------
export function validatePassword(password) {
  ensure(typeof password === 'string' && password.length >= MIN_PASSWORD && password.length <= 128, `Password must be ${MIN_PASSWORD}-128 characters`)
  ensure(/[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password), 'Password needs upper case, lower case and a number')
}

export async function createStaff({ username, email, password, fullName = '', role = 'staff' }) {
  username = String(username).trim().toLowerCase()
  email = String(email).trim().toLowerCase()
  ensure(USERNAME_RE.test(username), 'Username: 3-32 characters (a-z, 0-9, . _ -)')
  ensure(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'Enter a valid email address')
  ensure(ROLES.includes(role), 'Unknown role')
  validatePassword(password)
  ensure(!(await findProfileByLogin(username)), 'That username is taken', 409)
  ensure(!(await findProfileByLogin(email)), 'That email is already used', 409)
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { username, full_name: fullName }
  })
  if (error) throw new HttpError(400, error.message)
  try {
    const [row] = await db.insert(profiles).values({ id: data.user.id, username, email, fullName: String(fullName).trim().slice(0, 120), role }).returning()
    return row
  } catch (e) {
    await supabaseAdmin().auth.admin.deleteUser(data.user.id).catch(() => {})
    throw e
  }
}

export async function setPassword(userId, password) {
  validatePassword(password)
  const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, { password })
  if (error) throw new HttpError(400, error.message)
}

/** Disable or re-enable sign in (ban in Supabase Auth + flag on the profile). */
export async function setActive(userId, active) {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, { ban_duration: active ? 'none' : '876000h' })
  if (error) throw new HttpError(400, error.message)
  await db.update(profiles).set({ active }).where(eq(profiles.id, userId))
}

export async function removeStaff(userId) {
  const { error } = await supabaseAdmin().auth.admin.deleteUser(userId)
  if (error) throw new HttpError(400, error.message)
  await db.delete(profiles).where(eq(profiles.id, userId))
}
