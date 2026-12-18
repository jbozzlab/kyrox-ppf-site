const $ = s => document.querySelector(s)
const lang = document.documentElement.lang
const t = JSON.parse($('#strings')?.dataset.json || '{}')

// Lightweight bridge to analytics.js (GA4). Safe when analytics is disabled.
const track = (name, params = {}) => document.dispatchEvent(new CustomEvent('kx:track', { detail: { name, params } }))

// ---- navigation ---------------------------------------------------------------------------
const menu = $('.menu'), nav = $('nav')
if (menu && nav) {
  menu.onclick = () => menu.setAttribute('aria-expanded', nav.classList.toggle('open'))
  nav.onclick = () => { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false') }
}
document.addEventListener('click', e => { const l = $('.lang'); if (l && !e.target.closest('.lang')) l.open = false })
document.querySelectorAll('.lang a').forEach(a => a.onclick = () => {
  track('language_change', { language: a.lang })
  if ($('#scene')) a.hash = [...document.querySelectorAll('section[id]')].reverse().find(s => s.getBoundingClientRect().top < innerHeight / 2)?.id || 'home'
})

const post = (path, data) => fetch('/api/' + path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data), keepalive: true
}).then(async r => ({ status: r.status, ...(await r.json().catch(() => ({ error: 'error' }))) }))

// ---- hero slideshow (home page only) ------------------------------------------------------------
if ($('#scene')) {
  const img = $('#scene'), pause = $('#pause'), first = img.alt
  let second = false, timer
  const change = () => {
    second = !second
    img.src = second ? '/assets/3.webp' : '/assets/hero.webp'
    img.alt = second ? img.dataset.alt : first
    img.classList.toggle('second', second)
    $('#counter').textContent = second ? '02' : '01'
  }
  const run = on => {
    clearInterval(timer); timer = on ? setInterval(change, 12000) : null
    pause.textContent = on ? 'Ⅱ' : '▶'
    pause.setAttribute('aria-label', on ? pause.dataset.pause : pause.dataset.play)
  }
  run(!matchMedia('(prefers-reduced-motion: reduce)').matches)
  pause.onclick = () => run(!timer)
  $('#prev').onclick = $('#next').onclick = () => { run(false); change() }

  const highlight = () => {
    const id = [...document.querySelectorAll('section[id]')].reverse().find(s => s.getBoundingClientRect().top < innerHeight * .4)?.id || 'home'
    document.querySelectorAll('nav a').forEach(a => a.classList.toggle('current', a.hash === '#' + id))
  }
  addEventListener('scroll', highlight, { passive: true }); highlight()
}

// ---- conversion tracking (own counters + GA4) -----------------------------------------------------
document.querySelectorAll('[data-event]').forEach(a => a.addEventListener('click', () => {
  post('event', { event: a.dataset.event }).catch(() => {})
  track(a.dataset.event === 'whatsapp' ? 'whatsapp_click' : 'phone_click', { page_language: lang })
}))
document.querySelectorAll('[data-film]').forEach(a => a.addEventListener('click', () => {
  const opt = $('option[data-id="' + a.dataset.film + '"]')
  if (opt) opt.selected = true; else if (a.dataset.film === '' && $('#enquiry select')) $('#enquiry select').selectedIndex = 0
}))
const pre = document.querySelector('form#enquiry select')
if (pre && document.querySelector('.productpage h1')) {
  const name = document.querySelector('.productpage h1').textContent
  for (const o of pre.options) if (o.value === name) o.selected = true
}

// ---- warranty lookup ------------------------------------------------------------------------------
const lookup = $('#lookup')
let lastLookup = null
if (lookup) {
  const out = lookup.querySelector('output')
  lookup.elements.mode.onchange = e => {
    const order = e.target.value === 'order', code = lookup.elements.code
    code.disabled = code.parentElement.hidden = !order; code.required = order
    $('#idLabel').textContent = e.target.selectedOptions[0].textContent
    lookup.elements.identifier.value = ''; code.value = ''; out.replaceChildren(); $('#emailslot').replaceChildren()
  }
  lookup.oninput = () => { out.replaceChildren(); $('#emailslot').replaceChildren() }
  addEventListener('pagehide', () => { out.replaceChildren(); $('#emailslot').replaceChildren(); lookup.reset(); lookup.elements.mode.dispatchEvent(new Event('change')) })
}

function emailBox() {
  const slot = $('#emailslot'); slot.replaceChildren()
  const box = document.createElement('form')
  box.className = 'emailme'
  const label = document.createElement('label'); label.textContent = t.emailTo
  const input = document.createElement('input'); input.type = 'email'; input.name = 'to'; input.maxLength = 254; input.autocomplete = 'email'
  label.append(input)
  const btn = document.createElement('button'); btn.className = 'btn'; btn.textContent = t.emailMe
  const msg = document.createElement('output'); msg.setAttribute('aria-live', 'polite')
  box.append(label, btn, msg)
  box.onsubmit = async e => {
    e.preventDefault(); btn.disabled = true; msg.textContent = '…'
    try {
      const res = await post('warranty-email', { ...lastLookup, to: input.value, language: lang })
      msg.textContent = res.error ? (res.error === 'no_email' ? t.emailNone : t[res.error] || t.error) : t.emailSent
      if (!res.error) track('warranty_email_request', { page_language: lang })
    } catch { msg.textContent = t.error } finally { btn.disabled = false }
  }
  slot.append(box)
}

// ---- forms (lookup + enquiry) ------------------------------------------------------------------------
for (const form of document.forms) {
  if (!['lookup', 'enquiry'].includes(form.id)) continue
  form.addEventListener('submit', async e => {
    e.preventDefault()
    const output = form.querySelector('output'), btn = form.querySelector('button.primary, button.btn')
    btn.disabled = true; output.textContent = '…'
    try {
      const payload = { ...Object.fromEntries(new FormData(form)), language: lang }
      if (form.id === 'enquiry') payload.source = new URLSearchParams(location.search).get('utm_source') || (document.referrer ? new URL(document.referrer).hostname : '')
      const res = await post(form.id, payload)
      output.replaceChildren()
      if (res.error) {
        output.textContent = t[res.error] || t.error
        if (form.id === 'lookup') { const a = document.createElement('a'); a.href = '#contact'; a.textContent = ' ' + t.support + ' →'; output.append(a) }
      } else if (form.id === 'lookup') {
        lastLookup = { mode: payload.mode, identifier: payload.identifier, code: payload.code }
        for (const item of res.results) {
          const box = document.createElement('article'); box.className = 'pad'
          box.textContent = [item.product + ' · ' + item.status, t.dates + ' · ' + item.start + ' – ' + item.end, item.terms].filter(Boolean).join('\n')
          output.append(box)
        }
        track('warranty_check', { page_language: lang })
        emailBox()
      } else {
        output.textContent = t.success; form.reset()
        track('generate_lead', { page_language: lang, method: 'enquiry_form' })
      }
    } catch { output.textContent = t.error } finally { btn.disabled = false }
  })
}
