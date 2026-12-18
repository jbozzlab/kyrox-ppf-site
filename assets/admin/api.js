export const session = { user: null, system: {}, onExpired: () => {} }

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status }
}

export async function api(method, path, body, { raw = false, headers = {} } = {}) {
  const init = { method, headers: { ...headers }, credentials: 'same-origin' }
  if (body !== undefined) {
    if (raw) init.body = body
    else { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json' }
  }
  let res
  try { res = await fetch(path, init) } catch { throw new ApiError('Network error. Check your connection.', 0) }
  const type = res.headers.get('content-type') || ''
  const data = type.includes('json') ? await res.json().catch(() => ({})) : await res.text()
  if (res.status === 401 && !path.startsWith('/api/auth/login')) session.onExpired()
  if (!res.ok) throw new ApiError((data && data.error) || 'Request failed (' + res.status + ')', res.status)
  return data
}
export const get = (p, q) => api('GET', q ? p + '?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v != null)) : p)
export const post = (p, b = {}) => api('POST', p, b)
export const put = (p, b) => api('PUT', p, b)
export const del = p => api('DELETE', p)

const matrix = {
  super_admin: () => true,
  admin: a => a !== 'users',
  staff: a => !['users', 'products:write', 'delete', 'settings:write', 'audit:read'].includes(a)
}
export const can = action => !!session.user && matrix[session.user.role](action)
