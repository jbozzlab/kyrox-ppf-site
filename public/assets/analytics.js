// Google Analytics 4 with Consent Mode v2. Nothing is stored until the visitor accepts.
// The measurement id arrives as data-ga on this script tag (set from GA_MEASUREMENT_ID on the server).
(() => {
  const id = document.currentScript?.dataset.ga
  if (!id || navigator.doNotTrack === '1') return
  const KEY = 'kx_consent'
  window.dataLayer = window.dataLayer || []
  function gtag() { window.dataLayer.push(arguments) }
  window.gtag = gtag

  let saved = null
  try { saved = localStorage.getItem(KEY) } catch {}
  const state = v => ({ analytics_storage: v, ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' })
  gtag('consent', 'default', { ...state(saved === 'granted' ? 'granted' : 'denied'), wait_for_update: 500 })
  gtag('js', new Date())
  gtag('config', id, { anonymize_ip: true, allow_google_signals: false, allow_ad_personalization_signals: false })

  const s = document.createElement('script')
  s.async = true
  s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id)
  document.head.append(s)

  // Consent banner
  const banner = document.getElementById('consent')
  if (banner && !saved) banner.hidden = false
  banner?.addEventListener('click', e => {
    const choice = e.target.closest('[data-consent]')?.dataset.consent
    if (!choice) return
    try { localStorage.setItem(KEY, choice) } catch {}
    gtag('consent', 'update', state(choice))
    banner.hidden = true
  })

  // Custom events fired by site.js
  document.addEventListener('kx:track', e => gtag('event', e.detail.name, e.detail.params))
})()
