// Overview dashboard, staff users, site settings and the signed-in user's account page.
import { can, del, get, post, put, session } from './api.js'
import { ago, badge, confirmDialog, coverage, drawer, empty, field, fmtD, fmtDT, formValues, h, icon, label, langTabs, toast } from './ui.js'

const LANGS = ['en', 'ta', 'hi']
const SVG = 'http://www.w3.org/2000/svg'
const err = () => h('div', { class: 'form-error', role: 'alert', hidden: true })
const show = (box, e) => { box.textContent = e.message; box.hidden = false; toast(e.message, 'bad') }

// ---- overview ----------------------------------------------------------------------------------------------
function barChart(series) {
  const W = 640, H = 170, pad = 24, max = Math.max(3, ...series.map(s => s.n))
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'chart'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Enquiries per day, last 30 days')
  const bw = (W - pad) / series.length
  const mk = (tag, attrs, text) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e }
  for (const f of [0, .5, 1]) {
    const y = H - pad - (H - pad - 8) * f
    svg.append(mk('line', { x1: pad, x2: W, y1: y, y2: y }), mk('text', { x: 0, y: y + 3 }, Math.round(max * f)))
  }
  series.forEach((s, i) => {
    const bh = (H - pad - 8) * (s.n / max)
    const r = mk('rect', { x: pad + i * bw + 2, y: H - pad - bh, width: Math.max(2, bw - 4), height: Math.max(s.n ? 2 : 0, bh), rx: 2 })
    r.append(mk('title', {}, `${fmtD(s.day)}: ${s.n} enquir${s.n === 1 ? 'y' : 'ies'}`)); svg.append(r)
  })
  svg.append(mk('text', { x: pad, y: H - 6 }, fmtD(series[0].day)), mk('text', { x: W - 70, y: H - 6 }, fmtD(series.at(-1).day)))
  return svg
}

export async function overview() {
  const node = h('div', null, empty('Loading…'))
  const s = await get('/api/admin/stats')
  const t = s.totals, sys = session.system
  const kpi = (href, labelText, value, hint) => h('a', { class: 'card kpi', href }, h('div', { class: 'label' }, labelText), h('div', { class: 'value' }, value), h('div', { class: 'hint' }, hint))
  const warnings = [
    !sys.email ? h('div', { class: 'notice' }, 'Email is not configured. Warranty emails and new-enquiry alerts are disabled. Set RESEND_API_KEY and EMAIL_FROM.') : null,
    sys.email && !sys.alertRecipients ? h('div', { class: 'notice' }, 'No alert recipient. Set ENQUIRY_NOTIFY_TO to get an email for every new enquiry.') : null,
    !sys.analytics ? h('div', { class: 'notice info' }, 'Google Analytics is off. Set GA_MEASUREMENT_ID to start measuring visits.') : null,
    t.publishedProducts === 0 ? h('div', { class: 'notice info' }, 'No films are published. ', h('a', { href: '#/products' }, 'Add or publish a film'), ' so visitors see your range.') : null
  ]
  const conv = [['whatsapp', 'WhatsApp taps'], ['phone', 'Phone taps'], ['form', 'Enquiry forms'], ['warranty_check', 'Warranty checks'], ['warranty_email', 'Warranty emails requested']]
  node.replaceChildren(
    ...warnings.filter(Boolean),
    h('div', { class: 'kpis' },
      kpi('#/enquiries', 'New enquiries', t.newEnquiries, 'waiting for a first reply'),
      kpi('#/enquiries', 'Enquiries (30 days)', t.enquiries30, 'from the website form'),
      kpi('#/warranties', 'Active warranties', t.activeWarranties, `${t.expiringWarranties} expiring in 60 days`),
      kpi('#/products', 'Published films', t.publishedProducts, 'visible on the website'),
      kpi('#/customers', 'Customers', t.customers, 'in your records'),
      kpi('#/emails', 'Emails (30 days)', t.emails30, `${s.emailStatus.delivered || 0} delivered · ${(s.emailStatus.bounced || 0) + (s.emailStatus.failed || 0)} failed`)),
    h('div', { class: 'cols' },
      h('section', { class: 'card' }, h('header', null, h('h2', null, 'Enquiries, last 30 days')), h('div', { class: 'body' }, barChart(s.series))),
      h('section', { class: 'card' }, h('header', null, h('h2', null, 'Conversions, last 30 days')), h('ul', { class: 'list' }, conv.map(([k, l]) => h('li', null, h('span', { class: 'grow' }, l), h('b', null, s.events[k] || 0)))))),
    h('div', { class: 'cols', style: null },
      h('section', { class: 'card' }, h('header', null, h('h2', null, 'Latest enquiries'), h('span', { class: 'spacer' }), h('a', { class: 'btn sm', href: '#/enquiries' }, 'View all')),
        s.recent.length ? h('ul', { class: 'list' }, s.recent.map(e => h('li', null, h('a', { class: 'row', href: '#/enquiries/' + e.id }, h('span', { class: 'grow' }, h('b', null, e.name + ' · ' + e.city), h('small', null, `${e.vehicle}${e.interest ? ' · ' + e.interest : ''}`)), badge(e.stage), h('small', null, ago(e.createdAt)))))) : empty('No enquiries yet.')),
      h('section', { class: 'card' }, h('header', null, h('h2', null, 'Warranties expiring soon')),
        s.expiringSoon.length ? h('ul', { class: 'list' }, s.expiringSoon.map(w => h('li', null, h('a', { class: 'row', href: '#/warranties/' + w.id }, h('span', { class: 'grow' }, h('b', null, w.productName), h('small', null, `${w.serial} · ends ${fmtD(w.endsOn)}`)), badge(coverage(w)))))) : empty('Nothing expires in the next 60 days.'))))
  return node
}

// ---- users ---------------------------------------------------------------------------------------------------------------
const roleOptions = [{ value: 'super_admin', label: 'Super admin (everything, manages users)' }, { value: 'admin', label: 'Admin (content, settings, delete)' }, { value: 'staff', label: 'Staff (enquiries, customers, warranties)' }]

function generatePassword() {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?']
  const rnd = n => crypto.getRandomValues(new Uint32Array(1))[0] % n
  const all = sets.join('')
  const chars = sets.map(s => s[rnd(s.length)])
  while (chars.length < 18) chars.push(all[rnd(all.length)])
  for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1);[chars[i], chars[j]] = [chars[j], chars[i]] }
  return chars.join('')
}

function openUser(u, reload) {
  const isNew = !u, self = u && u.id === session.user.id
  const e = err()
  const form = h('form', { class: 'grid', onsubmit: ev => ev.preventDefault() },
    field({ name: 'username', label: 'Username', required: true, readonly: !isNew, maxlength: 32, hint: isNew ? 'Lower case letters, numbers, dot, dash, underscore.' : 'Usernames cannot be changed.' }, u?.username),
    field({ name: 'email', label: 'Email (private, used by Supabase Auth)', type: 'email', required: true, readonly: !isNew }, u?.email),
    field({ name: 'fullName', label: 'Full name', maxlength: 120 }, u?.fullName),
    field({ name: 'role', label: 'Role', type: 'select', options: roleOptions, disabled: self }, u?.role || 'staff'),
    isNew ? field({ name: 'password', label: 'Initial password', required: true, hint: 'At least 12 characters with upper case, lower case and a number.' }, '') : null)
  if (isNew) form.elements.password.after(h('button', { type: 'button', class: 'btn sm', onclick: () => { form.elements.password.value = generatePassword() } }, 'Generate'))
  drawer({
    title: isNew ? 'Add staff user' : u.username, subtitle: isNew ? 'They can sign in right away' : `Last sign-in ${u.lastLoginAt ? fmtDT(u.lastLoginAt) : 'never'}`,
    build: close => {
      const save = h('button', { class: 'btn primary' }, isNew ? 'Create user' : 'Save changes')
      save.onclick = async () => {
        save.disabled = true; e.hidden = true
        try {
          const v = formValues(form)
          if (isNew) await post('/api/admin/users', { username: v.username, email: v.email, fullName: v.fullName, role: v.role, password: v.password })
          else await put('/api/admin/users/' + u.id, { fullName: v.fullName, role: self ? u.role : v.role })
          toast('User saved', 'ok'); close(); reload()
        } catch (x) { show(e, x) } finally { save.disabled = false }
      }
      const body = [e, form]
      const footer = [h('span', { class: 'spacer' }), save]
      if (!isNew) {
        const pw = h('input', { type: 'text', placeholder: 'New password', autocomplete: 'off' })
        body.push(h('div', { class: 'section' }, h('h3', null, 'Reset password'), h('div', { class: 'toolbar' }, pw,
          h('button', { type: 'button', class: 'btn sm', onclick: () => { pw.value = generatePassword() } }, 'Generate'),
          h('button', { type: 'button', class: 'btn sm primary', onclick: async () => {
            try { await post(`/api/admin/users/${u.id}/password`, { password: pw.value }); toast('Password updated. Share it securely.', 'ok'); pw.value = '' } catch (x) { show(e, x) }
          } }, 'Set password'))))
        if (!self) {
          footer.unshift(h('button', { class: 'btn', onclick: async () => {
            const next = !u.active
            if (!next && !(await confirmDialog('Disable user?', `${u.username} is signed out and cannot sign in until re-enabled.`, { confirm: 'Disable', danger: true }))) return
            try { await put('/api/admin/users/' + u.id, { active: next }); toast(next ? 'User enabled' : 'User disabled', 'ok'); close(); reload() } catch (x) { show(e, x) }
          } }, u.active ? 'Disable' : 'Enable'),
          h('button', { class: 'btn danger', onclick: async () => {
            if (!(await confirmDialog('Delete user?', `${u.username} is permanently removed from Supabase Auth.`, { confirm: 'Delete', danger: true }))) return
            try { await del('/api/admin/users/' + u.id); toast('User deleted'); close(); reload() } catch (x) { show(e, x) }
          } }, 'Delete'))
        }
      }
      return { body, footer }
    }
  })
}

export async function users() {
  const card = h('div', { class: 'card' })
  async function load() {
    const { rows } = await get('/api/admin/users')
    card.replaceChildren(h('div', { class: 'table-wrap' }, h('table', null,
      h('thead', null, h('tr', null, ['User', 'Role', 'Status', 'Last sign-in'].map(c => h('th', null, c)))),
      h('tbody', null, rows.map(u => h('tr', { tabindex: 0, onclick: () => openUser(u, load), onkeydown: ev => ev.key === 'Enter' && openUser(u, load) },
        h('td', null, h('b', null, u.fullName || u.username), h('span', { class: 'sub' }, `@${u.username} · ${u.email}`)),
        h('td', null, badge(u.role)), h('td', null, u.active ? badge('active') : badge('revoked')), h('td', null, u.lastLoginAt ? fmtDT(u.lastLoginAt) : 'Never')))))))
  }
  await load()
  return h('div', null, h('div', { class: 'toolbar' }, h('span', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: () => openUser(null, load) }, icon('plus', 16), 'Add user')), card)
}

// ---- settings ---------------------------------------------------------------------------------------------------------------
export async function settings() {
  const s = await get('/api/admin/settings')
  const editable = can('settings:write')
  const e = err()
  const d = { disabled: !editable }
  const form = h('form', { onsubmit: ev => ev.preventDefault() },
    h('div', { class: 'card' }, h('header', null, h('h2', null, 'Contact details')), h('div', { class: 'body grid' },
      field({ name: 'whatsapp', label: 'WhatsApp number', type: 'tel', placeholder: '+919876543210', hint: 'Include + and country code. Leave blank to hide WhatsApp buttons.', ...d }, s.whatsapp),
      field({ name: 'phone', label: 'Phone number', type: 'tel', placeholder: '+914412345678', hint: 'Shown as a tap-to-call link.', ...d }, s.phone),
      field({ name: 'email', label: 'Public email', type: 'email', ...d }, s.email),
      field({ name: 'hours', label: 'Opening hours', placeholder: 'Mo-Sa 09:00-19:00', hint: 'Schema.org format helps Google show your hours.', ...d }, s.hours))),
    h('div', { class: 'card', }, h('header', null, h('h2', null, 'Business address (for Google local results)')), h('div', { class: 'body grid' },
      field({ name: 'street', label: 'Street address', full: true, ...d }, s.street),
      field({ name: 'city', label: 'City', ...d, hint: 'When set, the site publishes LocalBusiness structured data.' }, s.city), field({ name: 'region', label: 'State', ...d }, s.region),
      field({ name: 'postcode', label: 'PIN code', ...d }, s.postcode))),
    h('div', { class: 'card' }, h('header', null, h('h2', null, 'Social profiles')), h('div', { class: 'body grid' },
      field({ name: 'instagram', label: 'Instagram URL', type: 'url', placeholder: 'https://instagram.com/…', ...d }, s.instagram),
      field({ name: 'facebook', label: 'Facebook URL', type: 'url', ...d }, s.facebook), field({ name: 'youtube', label: 'YouTube URL', type: 'url', ...d }, s.youtube))),
    h('div', { class: 'card' }, h('header', null, h('h2', null, 'Public text')), h('div', { class: 'body' },
      langTabs(LANGS, l => h('div', { class: 'grid' },
        field({ name: `area.${l}`, label: 'Service area text', type: 'textarea', rows: 2, full: true, ...d }, s.area[l]),
        field({ name: `privacy.${l}`, label: 'Privacy policy', type: 'textarea', rows: 7, full: true, ...d }, s.privacy[l]),
        field({ name: `terms.${l}`, label: 'Warranty terms (general)', type: 'textarea', rows: 7, full: true, ...d }, s.terms[l]))))))
  const save = h('button', { class: 'btn primary', onclick: async () => {
    save.disabled = true; e.hidden = true
    try { await put('/api/admin/settings', formValues(form)); toast('Settings saved. The website is updated.', 'ok') } catch (x) { show(e, x) } finally { save.disabled = false }
  } }, 'Save settings')
  const sys = session.system
  const testTo = h('input', { type: 'email', placeholder: session.user.email, 'aria-label': 'Test recipient' })
  const status = (ok, text) => h('li', null, h('span', { class: 'grow' }, text), h('span', { class: 'badge ' + (ok ? 'ok' : 'warn') }, ok ? 'Connected' : 'Not configured'))
  const statusCard = h('div', { class: 'card' }, h('header', null, h('h2', null, 'Integrations')), h('ul', { class: 'list' },
    status(true, 'Supabase PostgreSQL, Auth and Storage'), status(sys.email, `Resend email${sys.emailFrom ? ' · ' + sys.emailFrom : ''}`),
    status(sys.webhook, 'Resend delivery webhook (live delivery status)'), status(sys.analytics, `Google Analytics${sys.gaId ? ' · ' + sys.gaId : ''}`),
    h('li', null, h('span', { class: 'grow' }, 'Send a test email'), h('div', { class: 'toolbar', style: null }, testTo, h('button', { class: 'btn sm', disabled: !sys.email || !editable, onclick: async ev => {
      ev.currentTarget.disabled = true
      try { await post('/api/admin/emails/test', { to: testTo.value }); toast('Test email sent. Check the inbox.', 'ok') } catch (x) { toast(x.message, 'bad') } finally { ev.currentTarget.disabled = !sys.email }
    } }, 'Send')))))
  return h('div', null, statusCard, h('div', { class: 'spacer-y' }), e, form, editable ? h('div', { class: 'toolbar' }, save) : h('div', { class: 'notice info' }, 'Your role cannot edit settings.'))
}

// ---- account ----------------------------------------------------------------------------------------------------------------
export function account() {
  const u = session.user
  const e = err()
  const form = h('form', { class: 'grid', onsubmit: ev => ev.preventDefault() },
    field({ name: 'current', label: 'Current password', type: 'password', required: true, autocomplete: 'current-password' }),
    h('span'),
    field({ name: 'password', label: 'New password', type: 'password', required: true, autocomplete: 'new-password', hint: 'At least 12 characters with upper case, lower case and a number.' }),
    field({ name: 'confirm', label: 'Repeat new password', type: 'password', required: true, autocomplete: 'new-password' }))
  const save = h('button', { class: 'btn primary', onclick: async () => {
    const v = formValues(form)
    e.hidden = true
    if (v.password !== v.confirm) return show(e, new Error('The new passwords do not match'))
    save.disabled = true
    try { await post('/api/auth/password', { current: v.current, password: v.password }); form.reset(); toast('Password changed', 'ok') } catch (x) { show(e, x) } finally { save.disabled = false }
  } }, 'Change password')
  return h('div', { class: 'cols' },
    h('section', { class: 'card' }, h('header', null, h('h2', null, 'Change password')), h('div', { class: 'body' }, e, form, h('div', { class: 'toolbar' }, save))),
    h('section', { class: 'card' }, h('header', null, h('h2', null, 'Your profile')), h('div', { class: 'body' }, h('dl', { class: 'kv' },
      h('dt', null, 'Name'), h('dd', null, u.fullName || '—'), h('dt', null, 'Username'), h('dd', null, u.username), h('dt', null, 'Email'), h('dd', null, u.email),
      h('dt', null, 'Role'), h('dd', null, badge(u.role)), h('dt', null, 'Last sign-in'), h('dd', null, u.lastLoginAt ? fmtDT(u.lastLoginAt) : '—')))))
}
