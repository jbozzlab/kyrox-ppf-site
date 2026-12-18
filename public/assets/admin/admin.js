import { ApiError, api, can, get, post, session } from './api.js'
import { account, overview, settings, users } from './pages.js'
import { openers, screens } from './resources.js'
import { $, h, icon, toast } from './ui.js'

const app = document.getElementById('app')

const NAV = [
  { group: 'Workspace' },
  { id: 'overview', label: 'Overview', icon: 'home', flag: 'overview' },
  { id: 'enquiries', label: 'Enquiries', icon: 'inbox', badge: true },
  { id: 'customers', label: 'Customers', icon: 'users' },
  { id: 'warranties', label: 'Warranties', icon: 'shield' },
  { id: 'products', label: 'Products', icon: 'box' },
  { group: 'System' },
  { id: 'emails', label: 'Email log', icon: 'mail', perm: 'emails:read' },
  { id: 'users', label: 'Staff users', icon: 'user', perm: 'users' },
  { id: 'settings', label: 'Settings', icon: 'gear' },
  { id: 'audit', label: 'Activity log', icon: 'log', perm: 'audit:read' }
]
const TITLES = {
  overview: ['Overview', 'How the website and business are doing'], enquiries: ['Enquiries', 'Leads from the website contact form'],
  customers: ['Customers', 'People you have served'], warranties: ['Warranties', 'Issue, verify and email warranty certificates'],
  products: ['Products', 'Films shown on the website'], emails: ['Email log', 'Every email sent from the site and dashboard'],
  users: ['Staff users', 'Who can sign in to this dashboard'], settings: ['Settings', 'Contact details, legal text and integrations'],
  audit: ['Activity log', 'Who changed what, and when'], account: ['My account', 'Password and profile']
}

// ---- sign in ---------------------------------------------------------------------------------------------
function renderLogin(message = '') {
  document.title = 'Sign in · Kyrox PPF Admin'
  const err = h('div', { class: 'form-error', role: 'alert', hidden: !message }, message)
  const user = h('input', { name: 'username', required: true, autocomplete: 'username', autofocus: true, placeholder: 'Username' })
  const pass = h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password', placeholder: 'Password' })
  const btn = h('button', { class: 'btn primary' }, 'Sign in')
  const form = h('form', {
    onsubmit: async e => {
      e.preventDefault(); btn.disabled = true; err.hidden = true
      try {
        const r = await post('/api/auth/login', { username: user.value, password: pass.value })
        session.user = r.user; session.system = r.system
        start()
      } catch (x) { err.textContent = x.status === 429 ? 'Too many attempts. Try again in 15 minutes.' : x.message; err.hidden = false; pass.value = ''; pass.focus() } finally { btn.disabled = false }
    }
  },
    h('label', { class: 'field' }, h('span', null, 'Username or email'), user),
    h('label', { class: 'field' }, h('span', null, 'Password'), pass), err, btn)
  app.className = ''
  app.replaceChildren(h('div', { class: 'login' }, h('div', { class: 'login-card' },
    h('div', { class: 'brand', style: null }, 'KYROX ', h('b', null, 'PPF'), h('small', null, 'Admin dashboard')),
    h('h1', null, 'Sign in'), h('p', null, 'Staff access only. Activity is logged.'), form)))
}
session.onExpired = () => { if (session.user) { session.user = null; renderLogin('Your session has expired. Please sign in again.') } }

// ---- shell + router --------------------------------------------------------------------------------------------
let side, main, newCount
async function start() {
  app.className = ''
  const u = session.user
  newCount = h('span', { class: 'count', hidden: true })
  side = h('aside', { class: 'side', 'aria-label': 'Primary' },
    h('div', { class: 'brand' }, h('div', null, 'KYROX ', h('b', null, 'PPF'), h('small', null, 'Admin dashboard'))),
    h('nav', { class: 'nav' }, NAV.filter(n => (!n.perm || can(n.perm)) && (!n.flag || session.system[n.flag])).map(n => n.group ? h('div', { class: 'nav-label' }, n.group) : h('a', { href: '#/' + n.id, 'data-id': n.id }, icon(n.icon), n.label, n.badge ? newCount : null)),
      h('a', { href: '/en/', target: '_blank', rel: 'noopener' }, icon('ext'), 'View website')),
    h('div', { class: 'side-foot' }, h('div', { class: 'avatar' }, (u.fullName || u.username)[0].toUpperCase()),
      h('div', null, h('b', null, u.fullName || u.username), h('small', null, u.role.replace('_', ' '))),
      h('a', { href: '#/account', class: 'btn ghost sm', title: 'My account', 'aria-label': 'My account', style: null }, icon('gear', 16)),
      h('button', { title: 'Sign out', 'aria-label': 'Sign out', onclick: async () => { await post('/api/auth/logout').catch(() => {}); session.user = null; renderLogin() } }, icon('out', 18))))
  main = h('main', { class: 'main', id: 'content' })
  app.replaceChildren(h('div', { class: 'layout' }, side, main))
  side.addEventListener('click', e => { if (e.target.closest('a')) side.classList.remove('open') })
  addEventListener('hashchange', route)
  route()
  refreshBadge(); setInterval(refreshBadge, 60_000)
}

async function refreshBadge() {
  if (!session.user || document.hidden) return
  try {
    const r = await get('/api/admin/enquiries', { filter: 'new', pageSize: 5 })
    newCount.textContent = r.total > 99 ? '99+' : r.total; newCount.hidden = r.total === 0
  } catch {}
}

let token = 0
async function route() {
  if (!session.user) return
  const home = session.system.overview ? 'overview' : 'enquiries'
  const [, page = home, id] = location.hash.split('?')[0].match(/^#\/([a-z]+)(?:\/([\w-]+))?/) || []
  const view = page || home
  if (!TITLES[view] || (view === 'overview' && !session.system.overview)) { location.hash = '#/' + home; return }
  const mine = ++token
  document.querySelectorAll('.nav a[data-id]').forEach(a => a.classList.toggle('on', a.dataset.id === view))
  const [title, sub] = TITLES[view]
  document.title = `${title} · Kyrox PPF Admin`
  main.replaceChildren(h('div', { class: 'topbar' }, h('button', { class: 'btn burger', 'aria-label': 'Menu', onclick: () => side.classList.toggle('open') }, icon('menu')), h('div', null, h('h1', null, title), h('div', { class: 'sub' }, sub))), h('div', { class: 'empty' }, 'Loading…'))
  const topbar = main.firstChild
  let content, reload
  try {
    if (view === 'overview') content = await overview()
    else if (view === 'users') content = await users()
    else if (view === 'settings') content = await settings()
    else if (view === 'account') content = account()
    else if (screens[view]) { const s = screens[view](); content = s.node; reload = s.reload }
    if (mine !== token) return
    main.replaceChildren(topbar, content)
    main.focus?.()
    if (id && openers[view] && /^\d+$/.test(id)) openers[view](Number(id), reload || (() => {})).catch(e => toast(e.message, 'bad'))
  } catch (e) {
    if (mine === token && e.status !== 401) main.replaceChildren(topbar, h('div', { class: 'notice' }, e.message || 'Something went wrong.'))
  }
}

// ---- boot --------------------------------------------------------------------------------------------------------------
window.addEventListener('unhandledrejection', e => { if (e.reason instanceof ApiError && e.reason.status === 401) return; toast(e.reason?.message || 'Unexpected error', 'bad') })
try {
  const me = await api('GET', '/api/auth/me')
  session.user = me.user; session.system = me.system
  start()
} catch { renderLogin() }
