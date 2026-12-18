// List + editor screens for enquiries, products, customers, warranties, email log and audit log.
import { api, can, del, get, post, put, session } from './api.js'
import { $, $$, addDays, ago, badge, confirmDialog, copyButton, coverage, drawer, empty, field, fmtD, fmtDT, formValues, h, icon, label, langTabs, todayIST, toast } from './ui.js'

const LANGS = ['en', 'ta', 'hi']
const listState = {}
const base = key => '/api/admin/' + key

/** Run an async save/delete action: disables the button, shows server errors inside the panel. */
async function busy(btn, errBox, fn) {
  btn.disabled = true; errBox.hidden = true
  try { return await fn() } catch (e) { errBox.textContent = e.message; errBox.hidden = false; errBox.scrollIntoView({ block: 'nearest' }); toast(e.message, 'bad') } finally { btn.disabled = false }
}
const errorBox = () => h('div', { class: 'form-error', role: 'alert', hidden: true })

// ---- generic list page --------------------------------------------------------------------------------
function listPage(cfg) {
  const st = (listState[cfg.key] ??= { q: '', page: 1, filter: cfg.filters?.[0]?.value ?? '', sort: cfg.defaultSort || '' })
  const tableBox = h('div', { class: 'card' })
  let timer
  const search = h('input', { type: 'search', class: 'search', placeholder: cfg.placeholder || 'Search…', 'aria-label': 'Search', value: st.q, oninput: () => { clearTimeout(timer); timer = setTimeout(() => { st.q = search.value; st.page = 1; load() }, 250) } })
  const filter = cfg.filters ? h('select', { 'aria-label': 'Filter', onchange: e => { st.filter = e.target.value; st.page = 1; load() } }, cfg.filters.map(f => h('option', { value: f.value, selected: f.value === st.filter }, f.label))) : null
  const exportUrl = () => `${base(cfg.key)}/export?` + new URLSearchParams({ q: st.q, filter: st.filter, sort: st.sort })
  const toolbar = h('div', { class: 'toolbar' }, search, filter, h('span', { class: 'spacer' }),
    cfg.exportable && can('export') ? h('a', { class: 'btn', href: '#', onclick: e => { e.preventDefault(); location.href = exportUrl() } }, icon('download', 16), 'Export CSV') : null,
    cfg.create && can(cfg.create.perm) ? h('button', { class: 'btn primary', onclick: () => cfg.open(null, load) }, icon('plus', 16), cfg.create.label) : null)
  const node = h('div', null, toolbar, tableBox)

  async function load() {
    tableBox.replaceChildren(empty('Loading…'))
    let data
    try { data = await get(base(cfg.key), { q: st.q, page: st.page, filter: st.filter, sort: st.sort, pageSize: 20 }) } catch (e) { tableBox.replaceChildren(empty(e.message)); return }
    cfg.onData?.(data)
    if (!data.rows.length) { tableBox.replaceChildren(empty(st.q || st.filter ? 'Nothing matches your search or filter.' : cfg.emptyText || 'Nothing here yet.')); return }
    const head = h('tr', null, cfg.columns.map(c => h('th', {
      class: c.sort ? 'sortable' : '', 'aria-sort': st.sort === c.sort ? 'ascending' : st.sort === '-' + c.sort ? 'descending' : 'none',
      onclick: c.sort ? () => { st.sort = st.sort === c.sort ? '-' + c.sort : c.sort; load() } : null
    }, c.label, st.sort === c.sort ? ' ▲' : st.sort === '-' + c.sort ? ' ▼' : '')))
    const rows = data.rows.map(r => h('tr', { tabindex: cfg.open ? 0 : null, onclick: cfg.open ? () => cfg.open(r.id, load) : null, onkeydown: cfg.open ? e => { if (e.key === 'Enter') cfg.open(r.id, load) } : null }, cfg.columns.map(c => h('td', { class: c.class }, c.render(r)))))
    const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
    tableBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', null, h('thead', null, head), h('tbody', null, rows))),
      h('div', { class: 'pager' }, h('span', null, `${(data.page - 1) * data.pageSize + 1}–${Math.min(data.total, data.page * data.pageSize)} of ${data.total}`), h('span', { class: 'spacer' }),
        h('button', { class: 'btn sm', disabled: data.page <= 1, onclick: () => { st.page--; load() } }, 'Previous'),
        h('span', null, `Page ${data.page} / ${pages}`),
        h('button', { class: 'btn sm', disabled: data.page >= pages, onclick: () => { st.page++; load() } }, 'Next')))
  }
  load()
  return { node, reload: load }
}

const two = (a, b) => h('div', null, a, b ? h('span', { class: 'sub' }, b) : null)
const setHash = hash => history.replaceState(null, '', hash)

// ---- enquiries -------------------------------------------------------------------------------------------
async function openEnquiry(id, reload) {
  if (!id) return
  const [e, staff] = await Promise.all([get(base('enquiries') + '/' + id), get(base('staff'))])
  setHash('#/enquiries/' + id)
  const err = errorBox()
  const form = h('form', { class: 'grid', onsubmit: ev => ev.preventDefault() },
    field({ name: 'stage', label: 'Stage', type: 'select', options: ['new', 'contacted', 'qualified', 'closed', 'spam'].map(v => ({ value: v, label: label(v) })) }, e.stage),
    field({ name: 'assignedTo', label: 'Assigned to', type: 'select', options: [{ value: '', label: 'Unassigned' }, ...staff.rows.map(s => ({ value: s.id, label: s.fullName || s.username }))] }, e.assignedTo),
    field({ name: 'notes', label: 'Internal notes', type: 'textarea', rows: 5, full: true, maxlength: 4000, hint: 'Visible to staff only.' }, e.notes))
  const phone = e.reachType === 'phone' ? e.reach.replace(/[^\d+]/g, '') : ''
  drawer({
    title: e.name, subtitle: `Enquiry #${e.id} · received ${fmtDT(e.createdAt)}`, onClose: () => setHash('#/enquiries'),
    build: close => {
      const save = h('button', { class: 'btn primary' }, 'Save changes')
      save.onclick = () => busy(save, err, async () => {
        await put(base('enquiries') + '/' + id, { ...e, ...formValues(form), assignedTo: form.elements.assignedTo.value, version: e.version })
        toast('Enquiry updated', 'ok'); close(); reload()
      })
      const delBtn = can('delete') ? h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmDialog('Delete enquiry?', `This permanently deletes the enquiry from ${e.name}.`, { confirm: 'Delete', danger: true })) { await busy(delBtn, err, async () => { await del(base('enquiries') + '/' + id); toast('Enquiry deleted'); close(); reload() }) }
      } }, 'Delete') : null
      const actions = h('div', { class: 'toolbar' },
        e.reachType === 'email' ? h('a', { class: 'btn sm', href: 'mailto:' + e.reach }, 'Email') : h('a', { class: 'btn sm', href: 'tel:' + phone }, 'Call'),
        phone ? h('a', { class: 'btn sm', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + phone.replace('+', '').replace(/^(\d{10})$/, '91$1') }, 'WhatsApp') : null,
        can('customers:write') ? h('button', { class: 'btn sm', onclick: async ev => { await busy(ev.currentTarget, err, async () => { const r = await post(`${base('enquiries')}/${id}/customer`); toast(r.created ? 'Customer created' : 'Existing customer found', 'ok'); location.hash = '#/customers' }) } }, 'Add as customer') : null,
        e.reachType === 'email' && can('enquiries:write') && session.system.email ? h('button', { class: 'btn sm', onclick: async ev => { if (await confirmDialog('Send acknowledgement?', `Send the automatic thank-you email to ${e.reach} again?`, { confirm: 'Send' })) await busy(ev.currentTarget, err, async () => { await post(`${base('enquiries')}/${id}/reply`); toast('Email sent', 'ok') }) } }, 'Send acknowledgement') : null)
      return {
        body: [err, actions,
          h('dl', { class: 'kv' },
            h('dt', null, 'Contact'), h('dd', null, e.reach), h('dt', null, 'City'), h('dd', null, e.city), h('dt', null, 'Vehicle'), h('dd', null, e.vehicle),
            h('dt', null, 'Film'), h('dd', null, e.interest || '—'), h('dt', null, 'Message'), h('dd', null, e.message || '—'),
            h('dt', null, 'Language'), h('dd', null, e.language.toUpperCase()), h('dt', null, 'Source'), h('dd', null, e.source || 'Direct')),
          form],
        footer: [delBtn, h('span', { class: 'spacer' }), save]
      }
    }
  })
}

// ---- products ---------------------------------------------------------------------------------------------------
async function openProduct(id, reload) {
  const p = id ? await get(base('products') + '/' + id) : { name: '', slug: '', state: 'draft', imageUrl: '', imagePath: null, microns: 180, sortOrder: 0, i18n: Object.fromEntries(LANGS.map(l => [l, { finish: '', alt: '', summary: '', features: '', terms: '' }])) }
  if (id) setHash('#/products/' + id)
  const editable = can('products:write')
  const err = errorBox()
  const img = h('img', { alt: 'Product preview', src: p.imageUrl || 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==' })
  const urlInput = h('input', { type: 'hidden', name: 'imageUrl', value: p.imageUrl }), pathInput = h('input', { type: 'hidden', name: 'imagePath', value: p.imagePath || '' })
  const file = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onchange: async ev => {
    const f = ev.target.files[0]; if (!f) return
    if (f.size > 5 * 1024 * 1024) return toast('Image must be 5 MB or smaller', 'bad')
    try {
      const r = await api('POST', '/api/admin/upload', f, { raw: true, headers: { 'Content-Type': f.type } })
      urlInput.value = r.url; pathInput.value = r.path; img.src = r.url; toast('Image uploaded', 'ok')
    } catch (e) { toast(e.message, 'bad') }
  } })
  const form = h('form', { onsubmit: ev => ev.preventDefault() },
    h('div', { class: 'grid' },
      field({ name: 'name', label: 'Film name', required: true, maxlength: 80, disabled: !editable, full: true }, p.name),
      field({ name: 'state', label: 'Status', type: 'select', disabled: !editable, options: ['draft', 'published', 'archived'].map(v => ({ value: v, label: label(v) })), hint: 'Only published films appear on the website.' }, p.state),
      field({ name: 'microns', label: 'Thickness (μm)', type: 'number', min: 1, max: 9999, required: true, disabled: !editable }, p.microns),
      field({ name: 'slug', label: 'URL slug', maxlength: 60, placeholder: 'auto from name', disabled: !editable, hint: 'Used in /en/products/<slug>. Leave blank to generate.' }, p.slug),
      field({ name: 'sortOrder', label: 'Display order', type: 'number', min: -9999, max: 9999, disabled: !editable, hint: 'Lower numbers appear first.' }, p.sortOrder)),
    h('div', { class: 'section' }, h('h3', null, 'Photo'), h('div', { class: 'img-field' }, img,
      h('div', null, editable ? h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Upload image') : null, file, urlInput, pathInput,
        h('div', { class: 'muted', style: null }, 'JPEG, PNG or WebP up to 5 MB. Stored in Supabase Storage and public. Use approved images only.')))),
    h('div', { class: 'section' }, h('h3', null, 'Website content'), langTabs(LANGS, l => h('div', { class: 'grid' },
      field({ name: `i18n.${l}.finish`, label: 'Finish', maxlength: 120, disabled: !editable }, p.i18n[l].finish),
      field({ name: `i18n.${l}.summary`, label: 'Warranty summary', maxlength: 120, placeholder: 'e.g. 3 years', disabled: !editable }, p.i18n[l].summary),
      field({ name: `i18n.${l}.alt`, label: 'Image description (alt text)', maxlength: 180, full: true, disabled: !editable }, p.i18n[l].alt),
      field({ name: `i18n.${l}.features`, label: 'Specification & benefits', type: 'textarea', rows: 4, full: true, maxlength: 4000, disabled: !editable }, p.i18n[l].features),
      field({ name: `i18n.${l}.terms`, label: 'Default warranty terms', type: 'textarea', rows: 4, full: true, maxlength: 4000, disabled: !editable, hint: 'Copied into new warranties for this film.' }, p.i18n[l].terms)))))
  drawer({
    title: id ? p.name : 'New film', subtitle: id ? `Updated ${fmtDT(p.updatedAt)}` : 'Fill all three languages before publishing', onClose: () => id && setHash('#/products'),
    build: close => {
      const save = h('button', { class: 'btn primary' }, id ? 'Save changes' : 'Create film')
      save.onclick = () => busy(save, err, async () => {
        const v = formValues(form)
        const body = { ...v, imageUrl: urlInput.value, imagePath: pathInput.value, version: p.version }
        if (id) await put(base('products') + '/' + id, body); else await post(base('products'), body)
        toast('Film saved', 'ok'); close(); reload()
      })
      const delBtn = id && can('delete') ? h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmDialog('Delete film?', `"${p.name}" is removed from the website. Existing warranties keep their issued name and terms.`, { confirm: 'Delete', danger: true })) await busy(delBtn, err, async () => { await del(base('products') + '/' + id); toast('Film deleted'); close(); reload() })
      } }, 'Delete') : null
      return { body: [err, form], footer: [delBtn, id && p.state === 'published' ? h('a', { class: 'btn', href: `/en/products/${p.slug}`, target: '_blank', rel: 'noopener' }, icon('ext', 15), 'View on site') : null, h('span', { class: 'spacer' }), editable ? save : null] }
    }
  })
}

// ---- customers -----------------------------------------------------------------------------------------------------
async function openCustomer(id, reload) {
  const c = id ? await get(base('customers') + '/' + id) : { name: '', city: '', email: '', phone: '', language: 'en', notes: '' }
  if (id) setHash('#/customers/' + id)
  const editable = can('customers:write')
  const err = errorBox()
  const form = h('form', { class: 'grid', onsubmit: ev => ev.preventDefault() },
    field({ name: 'name', label: 'Name', required: true, maxlength: 120, full: true, disabled: !editable }, c.name),
    field({ name: 'email', label: 'Email', type: 'email', maxlength: 254, disabled: !editable }, c.email),
    field({ name: 'phone', label: 'Phone', type: 'tel', maxlength: 20, hint: 'Include country code for non-Indian numbers.', disabled: !editable }, c.phone),
    field({ name: 'city', label: 'City', maxlength: 120, disabled: !editable }, c.city),
    field({ name: 'language', label: 'Preferred language', type: 'select', options: [{ value: 'en', label: 'English' }, { value: 'ta', label: 'தமிழ் (Tamil)' }, { value: 'hi', label: 'हिंदी (Hindi)' }], disabled: !editable }, c.language),
    field({ name: 'notes', label: 'Notes', type: 'textarea', rows: 4, full: true, maxlength: 4000, disabled: !editable }, c.notes))
  drawer({
    title: id ? c.name : 'New customer', subtitle: id ? `Added ${fmtDT(c.createdAt)}` : 'Provide a phone number or an email address', onClose: () => id && setHash('#/customers'),
    build: close => {
      const save = h('button', { class: 'btn primary' }, id ? 'Save changes' : 'Create customer')
      save.onclick = () => busy(save, err, async () => {
        const body = { ...formValues(form), version: c.version }
        if (id) await put(base('customers') + '/' + id, body); else await post(base('customers'), body)
        toast('Customer saved', 'ok'); close(); reload()
      })
      const delBtn = id && can('delete') ? h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmDialog('Delete customer?', `${c.name} is removed. Their warranties stay but are no longer linked.`, { confirm: 'Delete', danger: true })) await busy(delBtn, err, async () => { await del(base('customers') + '/' + id); toast('Customer deleted'); close(); reload() })
      } }, 'Delete') : null
      return { body: [err, form], footer: [delBtn, h('span', { class: 'spacer' }), editable ? save : null] }
    }
  })
}

// ---- warranties --------------------------------------------------------------------------------------------------------
async function openWarranty(id, reload) {
  const [prods, w] = await Promise.all([get(base('products'), { pageSize: 100, sort: 'name' }), id ? get(base('warranties') + '/' + id) : null])
  if (id) setHash('#/warranties/' + id)
  const today = todayIST()
  const d = w || { orderId: '', productId: '', customerId: null, customer: null, vehicle: '', installedOn: today, startsOn: today, endsOn: addDays(today, 365 * 3 - 1), status: 'issued', terms: { en: '', ta: '', hi: '' }, notes: '' }
  const editable = can('warranties:write')
  const err = errorBox()

  const customerId = h('input', { type: 'hidden', name: 'customerId', value: d.customerId ?? '' })
  const datalist = h('datalist', { id: 'cust-options' })
  const customerLabel = h('input', { name: 'customerLabel', list: 'cust-options', placeholder: 'Search by name, email or phone', autocomplete: 'off', disabled: !editable, value: d.customer ? `#${d.customer.id} ${d.customer.name}` : '' })
  let t
  customerLabel.oninput = () => {
    const m = customerLabel.value.match(/^#(\d+)\b/)
    customerId.value = m ? m[1] : ''
    clearTimeout(t)
    t = setTimeout(async () => {
      if (m || customerLabel.value.length < 2) return
      const r = await get(base('customers'), { q: customerLabel.value, pageSize: 10 }).catch(() => ({ rows: [] }))
      datalist.replaceChildren(...r.rows.map(c => h('option', { value: `#${c.id} ${c.name}` }, [c.email, c.phone].filter(Boolean).join(' · '))))
    }, 250)
  }

  const productSel = field({ name: 'productId', label: 'Film', type: 'select', required: true, disabled: !editable || !!id && false, options: [{ value: '', label: 'Select a film…' }, ...prods.rows.map(p => ({ value: p.id, label: `${p.name} (${p.microns} μm)${p.state !== 'published' ? ' · ' + p.state : ''}` })), ...(d.productId && !prods.rows.some(p => p.id === d.productId) ? [{ value: d.productId, label: d.productName }] : [])] }, d.productId)
  const form = h('form', { onsubmit: ev => ev.preventDefault() },
    h('div', { class: 'grid' },
      field({ name: 'orderId', label: 'Order ID', required: true, maxlength: 64, disabled: !editable, hint: 'Films with the same order ID share one verification code. Never reuse an order ID for another buyer.' }, d.orderId),
      productSel,
      h('label', { class: 'field' }, h('span', null, 'Customer (optional)'), customerLabel, customerId, datalist),
      field({ name: 'vehicle', label: 'Vehicle', maxlength: 120, disabled: !editable }, d.vehicle),
      field({ name: 'installedOn', label: 'Installed on', type: 'date', required: true, disabled: !editable }, d.installedOn),
      field({ name: 'status', label: 'Status', type: 'select', disabled: !editable, options: [{ value: 'issued', label: 'Issued' }, { value: 'revoked', label: 'Revoked' }] }, d.status),
      field({ name: 'startsOn', label: 'Coverage starts', type: 'date', required: true, disabled: !editable }, d.startsOn),
      field({ name: 'endsOn', label: 'Coverage ends (inclusive)', type: 'date', required: true, disabled: !editable }, d.endsOn)),
    h('div', { class: 'section' }, h('h3', null, 'Warranty terms (issued snapshot)'),
      h('div', { class: 'muted' }, 'Choosing a film copies its default terms. Later edits to the film never change an issued warranty.'),
      langTabs(LANGS, l => field({ name: `terms.${l}`, label: 'Terms', type: 'textarea', rows: 6, maxlength: 4000, disabled: !editable, full: true }, d.terms?.[l] ?? ''))),
    field({ name: 'notes', label: 'Internal notes', type: 'textarea', rows: 3, maxlength: 4000, disabled: !editable, full: true, hint: 'Never shown to customers.' }, d.notes))

  productSel.querySelector('select').onchange = async ev => {
    const p = prods.rows.find(x => String(x.id) === ev.target.value)
    if (!p || !editable) return
    const current = LANGS.some(l => form.elements[`terms.${l}`].value.trim())
    if (current && !(await confirmDialog('Replace terms?', 'Replace the current terms with the default terms of this film?', { confirm: 'Replace' }))) return
    for (const l of LANGS) form.elements[`terms.${l}`].value = p.i18n[l].terms
  }

  drawer({
    title: id ? `Warranty ${d.serial}` : 'New warranty', subtitle: id ? `Order ${d.orderId} · ${d.productName}` : 'A unique serial ID is generated when you save', onClose: () => id && setHash('#/warranties'),
    build: close => {
      const save = h('button', { class: 'btn primary' }, id ? 'Save changes' : 'Issue warranty')
      save.onclick = () => busy(save, err, async () => {
        const v = formValues(form)
        const body = { orderId: v.orderId, productId: v.productId, customerId: customerId.value, vehicle: v.vehicle, installedOn: v.installedOn, startsOn: v.startsOn, endsOn: v.endsOn, status: v.status, terms: v.terms, notes: v.notes, version: d.version }
        const saved = id ? await put(base('warranties') + '/' + id, body) : await post(base('warranties'), body)
        toast(id ? 'Warranty updated' : `Warranty issued: ${saved.serial}`, 'ok'); close(); reload(); if (!id) openWarranty(saved.id, reload)
      })
      const delBtn = id && can('delete') ? h('button', { class: 'btn danger', onclick: async () => {
        if (await confirmDialog('Delete warranty?', `Serial ${d.serial} will stop working for customers. Consider revoking instead to keep a record.`, { confirm: 'Delete', danger: true })) await busy(delBtn, err, async () => { await del(base('warranties') + '/' + id); toast('Warranty deleted'); close(); reload() })
      } }, 'Delete') : null
      const body = [err]
      if (id) {
        body.push(h('div', { class: 'section' }, h('h3', null, 'Identifiers'), h('dl', { class: 'kv' },
          h('dt', null, 'Status'), h('dd', null, badge(coverage(d))),
          h('dt', null, 'Serial ID'), h('dd', null, copyButton(d.serial)),
          h('dt', null, 'Order verification code'), h('dd', null, copyButton(d.verificationCode)),
          h('dt', null, 'Customer'), h('dd', null, d.customer ? `${d.customer.name}${d.customer.email ? ' · ' + d.customer.email : ''}` : '—'))))
      }
      body.push(form)
      if (id && can('warranties:send')) body.push(emailPanel(d, close, reload))
      if (id) {
        body.push(h('div', { class: 'section' }, h('h3', null, `Emails sent (${d.emails.length})`), d.emails.length ? h('ul', { class: 'timeline' }, d.emails.map(m => h('li', null, badge(m.status), ` ${m.toEmail} · ${m.language.toUpperCase()} · ${fmtDT(m.createdAt)}`, m.error ? h('div', { class: 'muted' }, m.error) : null))) : h('div', { class: 'muted' }, 'No emails sent yet.')))
        body.push(h('div', { class: 'section' }, h('h3', null, `Version history (${d.history.length})`), h('ul', { class: 'timeline' }, d.history.map(x => h('li', null, `v${x.version} · ${x.by || 'system'} · ${fmtDT(x.createdAt)} · ${x.snapshot.status}, ${fmtD(x.snapshot.startsOn)} → ${fmtD(x.snapshot.endsOn)}`)))))
      }
      return { body, footer: [delBtn, h('span', { class: 'spacer' }), editable ? save : null] }
    }
  })
}

function emailPanel(w, closeDrawer, reload) {
  const err = errorBox()
  const lang = w.customer?.language || 'en'
  const form = h('form', { class: 'grid', onsubmit: e => e.preventDefault() },
    field({ name: 'language', label: 'Language', type: 'select', options: [{ value: 'en', label: 'English' }, { value: 'ta', label: 'தமிழ்' }, { value: 'hi', label: 'हिंदी' }] }, lang),
    field({ name: 'to', label: 'Recipient email', type: 'email', required: true, maxlength: 254 }, w.customer?.email || ''),
    h('label', { class: 'field full' }, h('span', null, h('input', { type: 'checkbox', name: 'includeCode', checked: true }), ' Include the order verification code'), h('small', null, 'The code lets the buyer look up every film on this order.')))
  const pre = h('pre', { class: 'preview', hidden: true })
  const payload = () => ({ language: form.elements.language.value, to: form.elements.to.value, includeCode: form.elements.includeCode.checked })
  const preview = h('button', { type: 'button', class: 'btn', onclick: ev => busy(ev.currentTarget, err, async () => { const r = await post(`${base('warranties')}/${w.id}/preview`, payload()); pre.textContent = `Subject: ${r.subject}\n\n${r.text}`; pre.hidden = false }) }, 'Preview')
  const send = h('button', { type: 'button', class: 'btn primary', disabled: !session.system.email, onclick: async ev => {
    const btn = ev.currentTarget
    if (!form.reportValidity()) return
    if (!(await confirmDialog('Send warranty email?', `Email the warranty details for ${w.serial} to ${form.elements.to.value}?`, { confirm: 'Send email' }))) return
    await busy(btn, err, async () => { await post(`${base('warranties')}/${w.id}/send`, payload()); toast('Email sent', 'ok'); closeDrawer(); reload(); openWarranty(w.id, reload) })
  } }, 'Send email')
  return h('div', { class: 'section' }, h('h3', null, 'Email warranty to customer'),
    session.system.email ? null : h('div', { class: 'notice' }, 'Email is not configured. Set RESEND_API_KEY and EMAIL_FROM on the server to enable sending.'),
    err, form, h('div', { class: 'toolbar', }, preview, send), pre)
}

// ---- exported screens --------------------------------------------------------------------------------------------------
const stageFilters = [{ value: '', label: 'All stages' }, ...['new', 'contacted', 'qualified', 'closed', 'spam'].map(v => ({ value: v, label: label(v) }))]

export const screens = {
  enquiries: () => listPage({
    key: 'enquiries', placeholder: 'Search name, city, contact, vehicle…', filters: stageFilters, exportable: true, defaultSort: '-createdAt', emptyText: 'No enquiries yet. They appear here when visitors use the contact form.', open: openEnquiry,
    columns: [
      { label: 'Received', sort: 'createdAt', class: 'nowrap', render: r => two(ago(r.createdAt), fmtDT(r.createdAt)) },
      { label: 'Name', sort: 'name', render: r => two(r.name, r.city) },
      { label: 'Contact', render: r => r.reach },
      { label: 'Vehicle', render: r => two(r.vehicle, r.interest) },
      { label: 'Stage', sort: 'stage', render: r => badge(r.stage) },
      { label: 'Assigned', render: r => r.assignee || '—' }
    ]
  }),
  products: () => listPage({
    key: 'products', placeholder: 'Search films…', filters: [{ value: '', label: 'All statuses' }, { value: 'published', label: 'Published' }, { value: 'draft', label: 'Draft' }, { value: 'archived', label: 'Archived' }], create: { label: 'Add film', perm: 'products:write' }, open: openProduct, exportable: true, emptyText: 'No films yet. Add your first film to show it on the website.',
    columns: [
      { label: '', render: r => h('img', { class: 'thumb', src: r.imageUrl, alt: '', loading: 'lazy' }) },
      { label: 'Film', sort: 'name', render: r => two(r.name, '/' + r.slug) },
      { label: 'Thickness', sort: 'microns', render: r => r.microns + ' μm' },
      { label: 'Finish (EN)', render: r => r.i18n.en.finish || '—' },
      { label: 'Status', render: r => badge(r.state) },
      { label: 'Order', sort: 'sortOrder', render: r => r.sortOrder },
      { label: 'Updated', sort: 'updatedAt', class: 'nowrap', render: r => ago(r.updatedAt) }
    ]
  }),
  customers: () => listPage({
    key: 'customers', placeholder: 'Search name, email, phone, city…', create: { label: 'Add customer', perm: 'customers:write' }, open: openCustomer, exportable: true, defaultSort: '-createdAt', emptyText: 'No customers yet.',
    columns: [
      { label: 'Name', sort: 'name', render: r => r.name }, { label: 'City', sort: 'city', render: r => r.city || '—' },
      { label: 'Email', render: r => r.email || '—' }, { label: 'Phone', render: r => r.phone || '—' },
      { label: 'Language', render: r => r.language.toUpperCase() }, { label: 'Added', sort: 'createdAt', class: 'nowrap', render: r => fmtD(r.createdAt) }
    ]
  }),
  warranties: () => listPage({
    key: 'warranties', placeholder: 'Search serial, order, film, customer…', exportable: true, create: { label: 'Issue warranty', perm: 'warranties:write' }, open: openWarranty, defaultSort: '-createdAt', emptyText: 'No warranties issued yet.',
    filters: [{ value: '', label: 'All coverage' }, { value: 'active', label: 'Active' }, { value: 'expiring', label: 'Expiring in 60 days' }, { value: 'pending', label: 'Upcoming' }, { value: 'expired', label: 'Expired' }, { value: 'revoked', label: 'Revoked' }],
    columns: [
      { label: 'Order', sort: 'orderId', render: r => r.orderId }, { label: 'Serial', render: r => h('code', null, r.serial) },
      { label: 'Film', sort: 'productName', render: r => two(r.productName, r.vehicle) },
      { label: 'Customer', render: r => two(r.customerName || '—', r.customerEmail) },
      { label: 'Coverage ends', sort: 'endsOn', class: 'nowrap', render: r => two(fmtD(r.endsOn), 'from ' + fmtD(r.startsOn)) },
      { label: 'Status', render: r => badge(coverage(r)) }
    ]
  }),
  emails: () => listPage({
    key: 'emails', placeholder: 'Search recipient or subject…', emptyText: 'No emails sent yet.',
    filters: [{ value: '', label: 'All statuses' }, ...['accepted', 'delivered', 'delayed', 'bounced', 'complained', 'failed', 'queued'].map(v => ({ value: v, label: label(v) }))],
    columns: [
      { label: 'When', class: 'nowrap', render: r => two(ago(r.createdAt), fmtDT(r.createdAt)) },
      { label: 'Type', render: r => two(label(r.kind), r.trigger) },
      { label: 'To', render: r => r.toEmail }, { label: 'Subject', render: r => r.subject },
      { label: 'Status', render: r => badge(r.status) }, { label: 'Sent by', render: r => r.sender || 'system' },
      { label: 'Details', render: r => r.error || '' }
    ]
  }),
  audit: () => listPage({
    key: 'audit', placeholder: 'Search user, action, record…', emptyText: 'No activity yet.',
    columns: [
      { label: 'When', class: 'nowrap', render: r => fmtDT(r.createdAt) }, { label: 'User', render: r => r.actorName },
      { label: 'Action', render: r => h('code', null, r.action) }, { label: 'Record', render: r => `${r.entity} ${r.entityId}` },
      { label: 'Details', render: r => Object.entries(r.meta || {}).map(([k, v]) => `${k}: ${v}`).join(' · ') }, { label: 'IP', render: r => r.ip || '' }
    ]
  })
}
export const openers = { enquiries: openEnquiry, products: openProduct, customers: openCustomer, warranties: openWarranty }
