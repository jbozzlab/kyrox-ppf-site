import { createClient } from '@supabase/supabase-js'
import { config } from '../config.mjs'

// Two clients are used:
//  - admin: service-role/secret key. Server only. Used for Auth admin APIs and Storage writes.
//  - anon : publishable key. Used only to verify a user's password (signInWithPassword) and refresh sessions.
// Neither key is ever sent to the browser.
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }
let admin = null
let anon = null
let override = null

export function supabaseAdmin() {
  if (override?.admin) return override.admin
  if (!config.supabase.url || !config.supabase.serviceKey) throw new Error('Supabase is not configured')
  return (admin ??= createClient(config.supabase.url, config.supabase.serviceKey, options))
}

export function supabaseAnon() {
  if (override?.anon) return override.anon
  if (!config.supabase.url || !config.supabase.anonKey) throw new Error('Supabase is not configured')
  return (anon ??= createClient(config.supabase.url, config.supabase.anonKey, options))
}

/** Test hook / offline demo: replace the real clients with fakes. */
export const setSupabaseOverride = value => { override = value }
