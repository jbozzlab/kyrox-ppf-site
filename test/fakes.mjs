// In-memory stand-ins for Supabase Auth/Storage and Resend. Used by the automated tests and by `npm run local`.
// They implement only the small surface the app uses.
import { randomUUID } from 'node:crypto'

export function createFakeSupabase({ publicBase }) {
  const users = new Map() // id -> { id, email, password, banned }
  const access = new Map() // access token -> user id
  const refresh = new Map() // refresh token -> user id
  const objects = new Map() // `${bucket}/${path}` -> { bytes, contentType }
  const buckets = new Set()

  const issue = u => {
    const at = 'at_' + randomUUID(), rt = 'rt_' + randomUUID()
    access.set(at, u.id); refresh.set(rt, u.id)
    return { access_token: at, refresh_token: rt, expires_in: 3600 }
  }
  const byEmail = email => [...users.values()].find(u => u.email === email)
  const err = message => ({ data: { user: null, session: null }, error: { message } })

  const anon = {
    auth: {
      async signInWithPassword({ email, password }) {
        const u = byEmail(email)
        if (!u || u.password !== password || u.banned) return err('Invalid login credentials')
        return { data: { session: issue(u), user: { id: u.id } }, error: null }
      },
      async refreshSession({ refresh_token }) {
        const u = users.get(refresh.get(refresh_token))
        if (!u || u.banned) return err('Invalid refresh token')
        refresh.delete(refresh_token)
        return { data: { session: issue(u), user: { id: u.id } }, error: null }
      }
    }
  }

  const admin = {
    auth: {
      async getUser(token) {
        const u = users.get(access.get(token))
        return u && !u.banned ? { data: { user: { id: u.id, email: u.email } }, error: null } : err('invalid JWT')
      },
      admin: {
        async signOut(token) { access.delete(token); return { error: null } },
        async createUser({ email, password }) {
          if (byEmail(email)) return err('A user with this email address has already been registered')
          const u = { id: randomUUID(), email, password, banned: false }
          users.set(u.id, u)
          return { data: { user: { id: u.id, email } }, error: null }
        },
        async deleteUser(id) { users.delete(id); return { error: null } },
        async updateUserById(id, attrs) {
          const u = users.get(id)
          if (!u) return err('User not found')
          if (attrs.password) u.password = attrs.password
          if ('ban_duration' in attrs) u.banned = attrs.ban_duration !== 'none'
          return { data: { user: { id } }, error: null }
        }
      }
    },
    storage: {
      async getBucket(name) { return buckets.has(name) ? { data: { id: name }, error: null } : { data: null, error: { message: 'not found' } } },
      async createBucket(name) { buckets.add(name); return { data: { name }, error: null } },
      from(bucket) {
        return {
          async upload(path, bytes, opts) { objects.set(`${bucket}/${path}`, { bytes, contentType: opts?.contentType }); return { data: { path }, error: null } },
          getPublicUrl: path => ({ data: { publicUrl: `${publicBase}/storage/v1/object/public/${bucket}/${path}` } }),
          async remove(paths) { for (const p of paths) objects.delete(`${bucket}/${p}`); return { data: [], error: null } }
        }
      }
    }
  }
  return { anon, admin, state: { users, objects, buckets } }
}

export function createFakeMailer() {
  const outbox = []
  const send = async message => {
    if (message.to.some(t => t.includes('fail@'))) throw new Error('Resend: validation_error: simulated failure')
    outbox.push(message)
    return { id: 'msg_' + randomUUID().slice(0, 12) }
  }
  return { send, outbox }
}
