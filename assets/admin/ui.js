// Small DOM toolkit for the admin dashboard. Everything is built with textContent/DOM nodes (never innerHTML), so stored data cannot inject markup.
export function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k === 'class') el.className = v
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
    else if (k === 'for' || k === 'aria-label' || k.startsWith('data-') || k === 'list' || k === 'form' || k === 'role') el.setAttribute(k, v === true ? '' : v)
    else if (k in el) el[k] = v
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))) }
  return el
}
export const $ = (s, root = document) => root.querySelector(s)
export const $$ = (s, root = document) => [...root.querySelectorAll(s)]

const SVG = 'http://www.w3.org/2000/svg'
const paths = {
  home: 'M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2 M5.5 5h13l3.5 7v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-6z',
  box: 'M21 8l-9-5-9 5v8l9 5 9-5z M3 8l9 5 9-5 M12 13v8',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M22 21v-2a4 4 0 0 0-3-3.9 M16 3.1a4 4 0 0 1 0 7.8',
  shield: 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6z M8 12l3 3 5-6',
  mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z M22 6l-10 7L2 6',
  log: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h8',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2 M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  plus: 'M12 5v14M5 12h14',
  x: 'M18 6L6 18M6 6l12 12',
  menu: 'M3 6h18M3 12h18M3 18h18',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4 M7 10l5 5 5-5 M12 15V3',
  ext: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6 M15 3h6v6 M10 14L21 3'
}
export function icon(name, size = 18) {
  const s = document.createElementNS(SVG, 'svg')
  for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', paths[name] || ''); s.append(p)
  return s
}

// ---- formatting ---------------------------------------------------------------------------------
export const fmtDT = iso => iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '—'
export const fmtD = iso => iso ? new Date(String(iso).slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' }) : '—'
export function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return Math.floor(s / 60) + ' min ago'
  if (s < 86400) return Math.floor(s / 3600) + ' h ago'
  if (s < 86400 * 14) return Math.floor(s / 86400) + ' d ago'
  return fmtD(iso)
}
export const todayIST = () => new Date(Date.now() + 19_800_000).toISOString().slice(0, 10)
export const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10) }
export const coverage = w => { const t = todayIST(); return w.status === 'revoked' ? 'revoked' : t < w.startsOn ? 'pending' : t > w.endsOn ? 'expired' : 'active' }

const tone = { new: 'info', contacted: 'warn', qualified: 'info', closed: 'ok', spam: 'bad', published: 'ok', draft: 'warn', archived: '', active: 'ok', pending: 'info', expired: 'bad', revoked: 'bad', issued: 'ok', accepted: 'info', delivered: 'ok', delayed: 'warn', bounced: 'bad', complained: 'bad', failed: 'bad', queued: '', super_admin: 'info', admin: 'ok', staff: '' }
export const label = s => ({ pending: 'Upcoming', super_admin: 'Super admin' }[s] || String(s).replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()))
export const badge = s => h('span', { class: 'badge ' + (tone[s] ?? '') }, label(s))

// ---- toasts + dialogs -------------------------------------------------------------------------------------
export function toast(message, kind = '') {
  const t = h('div', { class: 'toast ' + kind }, message)
  document.getElementById('toasts').append(t)
  setTimeout(() => t.remove(), kind === 'bad' ? 7000 : 3500)
}

export function confirmDialog(title, text, { confirm = 'Confirm', danger = false } = {}) {
  return new Promise(resolve => {
    const dlg = h('dialog', null,
      h('div', { class: 'body' }, h('h2', null, title), h('p', null, text)),
      h('footer', null,
        h('button', { class: 'btn', onclick: () => dlg.close('no') }, 'Cancel'),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => dlg.close('yes') }, confirm)))
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'yes'); dlg.remove() })
    document.body.append(dlg); dlg.showModal()
  })
}

/** Slide-over panel. `build(close)` returns { body: Node[], footer: Node[] }. */
export function drawer({ title, subtitle, build, onClose }) {
  const prev = document.activeElement
  const overlay = h('div', { class: 'overlay' })
  const close = () => { overlay.remove(); document.removeEventListener('keydown', esc); prev?.focus?.(); onClose?.() }
  const esc = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close() }
  const { body, footer } = build(close)
  const panel = h('aside', { class: 'drawer', role: 'dialog', 'aria-label': title },
    h('header', null, h('div', null, h('h2', null, title), subtitle ? h('div', { class: 'muted' }, subtitle) : null),
      h('button', { class: 'btn ghost sm x', 'aria-label': 'Close', onclick: close }, icon('x'))),
    h('div', { class: 'scroll' }, body),
    footer?.length ? h('footer', null, footer) : null)
  overlay.append(panel)
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close() })
  document.addEventListener('keydown', esc)
  document.body.append(overlay)
  panel.querySelector('input,select,textarea,button.btn:not(.x)')?.focus()
  return { close, panel }
}

// ---- forms ---------------------------------------------------------------------------------------------------------
export function field(def, value) {
  const v = value ?? ''
  let control
  if (def.type === 'select') {
    control = h('select', { name: def.name, required: def.required, disabled: def.disabled },
      def.options.map(o => { const val = typeof o === 'object' ? o.value : o; return h('option', { value: val, selected: String(val) === String(v) }, typeof o === 'object' ? o.label : label(o)) }))
  } else if (def.type === 'textarea') {
    control = h('textarea', { name: def.name, rows: def.rows || 4, maxLength: def.maxlength, disabled: def.disabled, placeholder: def.placeholder }, v)
  } else {
    control = h('input', { name: def.name, type: def.type || 'text', value: v, required: def.required, placeholder: def.placeholder, maxLength: def.maxlength, readOnly: def.readonly, disabled: def.disabled, min: def.min, max: def.max, step: def.step, autocomplete: def.autocomplete || 'off', list: def.list })
  }
  return h('label', { class: 'field' + (def.full ? ' full' : '') }, h('span', null, def.label, def.required ? h('i', null, ' *') : null), control, def.hint ? h('small', null, def.hint) : null)
}

/** FormData -> object, expanding `a.b.c` names into nested objects. */
export function formValues(form) {
  const out = {}
  for (const [k, v] of new FormData(form)) {
    const parts = k.split('.'); let o = out
    parts.slice(0, -1).forEach(p => { o = o[p] ??= {} })
    o[parts.at(-1)] = v
  }
  return out
}

export function langTabs(langs, makePane) {
  const names = { en: 'English', ta: 'தமிழ் (Tamil)', hi: 'हिंदी (Hindi)' }
  const panes = langs.map((l, i) => h('div', { class: 'pane', hidden: i > 0, 'data-lang': l }, makePane(l)))
  const tabs = h('div', { class: 'tabs', role: 'tablist' }, langs.map((l, i) => h('button', {
    type: 'button', class: i === 0 ? 'on' : '', role: 'tab', onclick: e => {
      $$('button', tabs).forEach(b => b.classList.toggle('on', b === e.currentTarget))
      panes.forEach(p => { p.hidden = p.dataset.lang !== l })
    }
  }, names[l])))
  return h('div', null, tabs, panes)
}

export function copyButton(text) {
  return h('button', { type: 'button', class: 'copy', title: 'Copy', onclick: async e => { try { await navigator.clipboard.writeText(text); toast('Copied') } catch { toast('Copy failed', 'bad') } e.currentTarget.blur() } }, text)
}
export const empty = msg => h('div', { class: 'empty' }, msg)
