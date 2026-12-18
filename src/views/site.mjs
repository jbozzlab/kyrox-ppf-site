import { config } from '../config.mjs'
import { languages, translate } from '../i18n/copy.mjs'
import { esc, ldJson } from '../lib/html.mjs'

const NAMES = ['English', 'தமிழ்', 'हिंदी']
const SHORT = ['EN', 'தமிழ்', 'हिंदी']
const LOCALES = { en: 'en_IN', ta: 'ta_IN', hi: 'hi_IN' }

export const logo = '<span class="logo"><img src="/assets/kyrox.svg" width="158" height="32" alt="Kyrox PPF"></span>'
const icon = p => `<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${p}"/></svg>`
const arrow = icon('M3 12h17m-7-7 7 7-7 7')
const shield = icon('M12 2l9 4v5q0 7-9 11-9-4-9-11V6z M8 12l3 3 5-6')
const chat = icon('M3 21l1.5-5A9.4 9.4 0 1 1 8 20z M8 7q-2 3 2 7t7 2l-3-2-1 1q-3-1-4-4l1-1z')
const globe = icon('M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20')

const abs = p => config.origin + p
/** Public path of a page in a language. kind: home | privacy | terms | product */
export const pagePath = (l, kind = 'home', slug = '') => kind === 'home' ? `/${l}/` : kind === 'product' ? `/${l}/products/${slug}` : `/${l}/${kind}`

/** Path of the page for sitemap / hreflang. */
function alternates(kind, slug) {
  return [...languages.map(l => [l, abs(pagePath(l, kind, slug))]), ['x-default', abs(pagePath('en', kind, slug))]]
}

function structuredData({ l, kind, settings, films, product, t, faq }) {
  const same = [settings.instagram, settings.facebook, settings.youtube].filter(Boolean)
  const org = {
    '@type': 'Organization', '@id': abs('/#org'), name: 'Kyrox PPF', url: abs('/en/'),
    logo: abs('/assets/mark.svg'), image: abs('/assets/share.jpg'),
    ...(same.length ? { sameAs: same } : {}),
    ...(settings.phone || settings.email ? { contactPoint: { '@type': 'ContactPoint', contactType: 'sales', ...(settings.phone ? { telephone: settings.phone } : {}), ...(settings.email ? { email: settings.email } : {}), availableLanguage: ['English', 'Tamil', 'Hindi'], areaServed: 'IN' } } : {})
  }
  const graph = [org, { '@type': 'WebSite', '@id': abs('/#website'), url: abs('/en/'), name: 'Kyrox PPF', inLanguage: languages, publisher: { '@id': abs('/#org') } }]
  if (settings.city) {
    graph.push({
      '@type': 'AutomotiveBusiness', '@id': abs('/#business'), name: 'Kyrox PPF', url: abs('/en/'), image: abs('/assets/share.jpg'),
      ...(settings.phone ? { telephone: settings.phone } : {}), ...(settings.email ? { email: settings.email } : {}),
      ...(settings.hours ? { openingHours: settings.hours } : {}),
      address: { '@type': 'PostalAddress', ...(settings.street ? { streetAddress: settings.street } : {}), addressLocality: settings.city, ...(settings.region ? { addressRegion: settings.region } : {}), ...(settings.postcode ? { postalCode: settings.postcode } : {}), addressCountry: 'IN' }
    })
  }
  const productLd = p => {
    const i = p.i18n[l]
    return {
      '@type': 'Product', '@id': abs(pagePath(l, 'product', p.slug)) + '#product', name: p.name, url: abs(pagePath(l, 'product', p.slug)),
      image: p.imageUrl.startsWith('http') ? p.imageUrl : abs(p.imageUrl), description: [i.finish, i.features].filter(Boolean).join('. '),
      brand: { '@type': 'Brand', name: 'Kyrox' }, category: 'Paint protection film', sku: p.slug,
      additionalProperty: [{ '@type': 'PropertyValue', name: t('thickness'), value: p.microns, unitText: 'μm' }]
    }
  }
  if (kind === 'home') {
    if (faq) graph.push({ '@type': 'FAQPage', mainEntity: [1, 2, 3, 4].map(n => ({ '@type': 'Question', name: t('q' + n), acceptedAnswer: { '@type': 'Answer', text: t('a' + n) } })) })
    if (films.length) graph.push({ '@type': 'ItemList', name: t('choose'), itemListElement: films.map((p, n) => ({ '@type': 'ListItem', position: n + 1, url: abs(pagePath(l, 'product', p.slug)), name: p.name })) })
  }
  if (kind === 'product') {
    graph.push(productLd(product), {
      '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: t('home'), item: abs(pagePath(l)) },
        { '@type': 'ListItem', position: 2, name: t('products'), item: abs(pagePath(l) + '#products') },
        { '@type': 'ListItem', position: 3, name: product.name, item: abs(pagePath(l, 'product', product.slug)) }
      ]
    })
  }
  return ldJson({ '@context': 'https://schema.org', '@graph': graph })
}

/**
 * Render a public page.
 * kind: home | privacy | terms | product | notfound
 */
export function renderPage({ l, kind = 'home', settings, films = [], product = null }) {
  const i = languages.indexOf(l)
  const t = translate(i)
  const local = (obj, k) => esc(obj?.[k]?.[l] ?? '')
  const lt = (r, k) => esc(r.i18n[l][k])
  const anchor = id => `/${l}/#${id}`
  const links = ['home', 'products', 'about', 'contact'].map(id => `<a href="${anchor(id)}">${t(id)}</a>`).join('')
  const productUrl = p => pagePath(l, 'product', p.slug)

  const wa = p => `<a class="btn ghost" ${settings.whatsapp
    ? `data-event="whatsapp" href="https://wa.me/${settings.whatsapp.replace('+', '')}?text=${encodeURIComponent(t('quote') + ' ' + (p?.name || 'PPF'))}" target="_blank" rel="noopener"`
    : `href="${anchor('contact')}" data-film="${p?.id || ''}"`}>${chat}${t(p ? 'enquire' : 'wa')}</a>`

  // ---- metadata ----
  let title, description, ogImage = abs('/assets/share.jpg'), robots = 'index,follow,max-image-preview:large,max-snippet:-1'
  if (kind === 'home') { title = `Kyrox PPF | ${t('title')}`; description = t('description') }
  else if (kind === 'product') {
    title = `${product.name} · ${product.microns} μm ${t('tag')} | Kyrox PPF`
    description = [product.i18n[l].finish, `${t('thickness')} ${product.microns} μm`, `${t('cover')} ${product.i18n[l].summary}`, t('description')].filter(Boolean).join(' · ').slice(0, 300)
    ogImage = product.imageUrl.startsWith('http') ? product.imageUrl : abs(product.imageUrl)
  } else if (kind === 'notfound') { title = `404 | Kyrox PPF`; description = t('description'); robots = 'noindex,follow' }
  else { title = `Kyrox PPF | ${t(kind)}`; description = t('description') }
  const canonical = kind === 'notfound' ? '' : abs(pagePath(l, kind, product?.slug))
  const alts = kind === 'notfound' ? [] : alternates(kind, product?.slug)

  const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="robots" content="${robots}">
<meta name="theme-color" content="#0c0d0f">${canonical ? `<link rel="canonical" href="${canonical}">` : ''}
${alts.map(([x, href]) => `<link rel="alternate" hreflang="${x}" href="${href}">`).join('')}
<meta property="og:site_name" content="Kyrox PPF"><meta property="og:type" content="${kind === 'product' ? 'product' : 'website'}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}">
<meta property="og:image" content="${esc(ogImage)}"><meta property="og:image:alt" content="${esc(t('hero'))}"><meta property="og:locale" content="${LOCALES[l]}">${languages.filter(x => x !== l).map(x => `<meta property="og:locale:alternate" content="${LOCALES[x]}">`).join('')}${canonical ? `<meta property="og:url" content="${canonical}">` : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${esc(ogImage)}">
${config.analytics.gscVerification ? `<meta name="google-site-verification" content="${esc(config.analytics.gscVerification)}">` : ''}${config.analytics.bingVerification ? `<meta name="msvalidate.01" content="${esc(config.analytics.bingVerification)}">` : ''}
<link rel="icon" href="/assets/mark.svg" type="image/svg+xml"><link rel="manifest" href="/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800&family=Noto+Sans+Tamil:wght@400;600;800&family=Noto+Sans+Devanagari:wght@400;600;800&display=swap">
${kind === 'home' ? '<link rel="preload" as="image" href="/assets/hero.webp" fetchpriority="high">' : ''}
<link rel="stylesheet" href="/assets/style.css">
${kind !== 'notfound' ? `<script type="application/ld+json">${structuredData({ l, kind, settings, films, product, t, faq: true })}</script>` : ''}
<script src="/assets/site.js" defer></script>${config.analytics.gaId ? `<script src="/assets/analytics.js" defer data-ga="${esc(config.analytics.gaId)}"></script>` : ''}`

  const switchHref = x => pagePath(x, kind === 'notfound' ? 'home' : kind, product?.slug)

  const header = `<header><div class="wrap bar"><a href="${anchor('home')}" aria-label="Kyrox PPF">${logo}</a><nav aria-label="Main">${links}</nav>
<details class="lang"><summary>${globe}${SHORT[i]} ﹀</summary><div>${languages.map((x, j) => `<a lang="${x}" hreflang="${x}" href="${switchHref(x)}">${NAMES[j]}</a>`).join('')}</div></details>
<a class="btn warranty" href="${anchor('warranty')}">${shield}${t('warranty')}</a><button class="menu" aria-expanded="false" aria-label="${t('menu')}">☰</button></div></header>`

  const card = p => `<article><a href="${productUrl(p)}" class="cardlink" aria-label="${esc(p.name)}"><img src="${esc(p.imageUrl)}" alt="${lt(p, 'alt')}" loading="lazy" decoding="async"></a><div class="pad"><small>${lt(p, 'finish')}</small><h3><a href="${productUrl(p)}">${esc(p.name)}</a></h3>
<p>${t('thickness')} · ${p.microns} μm<br>${t('cover')} · ${lt(p, 'summary')}</p><details><summary>${t('details')}</summary><p>${lt(p, 'features')}</p><b>${t('terms')}</b><p>${lt(p, 'terms')}</p></details>${wa(p)}</div></article>`

  const enquiryForm = `<form id="enquiry"><div class="pair">${['name', 'city', 'reach', 'vehicle'].map(k => `<label>${t(k)}<input name="${k}" required maxlength="180" autocomplete="${{ name: 'name', city: 'address-level2', reach: 'off', vehicle: 'off' }[k]}"></label>`).join('')}</div>
<label>${t('interest')}<select name="interest"><option value="">—</option>${films.map(p => `<option data-id="${p.id}" value="${esc(p.name)}">${esc(p.name)}</option>`).join('')}</select></label>
<label>${t('message')}<textarea name="message" maxlength="1500"></textarea></label><div class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off"></label></div><a href="/${l}/privacy">${t('privacy')}</a><button class="btn primary">${t('send')}${arrow}</button><output aria-live="polite"></output></form>`

  let main
  if (kind === 'privacy' || kind === 'terms') {
    main = `<main id="main" class="wrap section legal"><h1>${t(kind)}</h1><p>${local(settings, kind) || esc(t(kind === 'privacy' ? 'policy' : 'a4'))}</p><a href="${anchor('contact')}">${t('contact')} →</a></main>`
  } else if (kind === 'notfound') {
    main = `<main id="main" class="wrap section legal"><h1>404</h1><p>${t('empty')}</p><a href="${pagePath(l)}">${t('home')} →</a></main>`
  } else if (kind === 'product') {
    main = `<main id="main" class="wrap section productpage"><nav class="crumbs" aria-label="Breadcrumb"><a href="${pagePath(l)}">${t('home')}</a> / <a href="${anchor('products')}">${t('products')}</a> / <span>${esc(product.name)}</span></nav>
<div class="split"><img src="${esc(product.imageUrl)}" alt="${lt(product, 'alt')}" fetchpriority="high"><div><div class="kicker">${lt(product, 'finish')}</div><h1>${esc(product.name)}</h1>
<p>${t('thickness')} · ${product.microns} μm<br>${t('cover')} · ${lt(product, 'summary')}</p><h2 class="h3">${t('details')}</h2><p>${lt(product, 'features')}</p><h2 class="h3">${t('terms')}</h2><p>${lt(product, 'terms')}</p>
<div class="actions">${wa(product)}<a class="btn" href="${anchor('warranty')}">${shield}${t('warranty')}</a></div><p><a class="help" href="${anchor('products')}">← ${t('allFilms')}</a></p></div></div>
<section class="section" id="contact"><div class="kicker">${t('contact')}</div><h2>${t('request')}</h2>${enquiryForm}</section></main>`
  } else {
    main = `<main id="main"><section class="hero"><img id="scene" fetchpriority="high" src="/assets/hero.webp" alt="${esc(t('hero'))}" data-alt="${esc(t('install'))}" width="1600" height="900">
<div class="wrap stage"><div><div class="kicker">${t('tag')}</div><h1>${t('headline')}<br><em>${t('accent')}</em></h1><p>${t('intro')}</p>
<div class="actions"><a class="btn primary" href="#products">${t('explore')}${arrow}</a>${wa()}</div></div>
<div class="controls"><strong id="counter">01</strong><span class="track"></span>02<button id="pause" data-play="${t('play')}" data-pause="${t('pause')}"></button><button id="prev" aria-label="${t('prev')}">${arrow}</button><button id="next" aria-label="${t('next')}">${arrow}</button></div></div></section>
<section class="wrap section" id="products"><div class="kicker">${t('range')}</div><div class="row"><h2>${t('choose')}</h2><a class="help" href="#contact">${t('help')} ${arrow}</a></div>
<div class="grid">${films.map(card).join('') || `<p>${t('empty')}</p>`}</div></section>
<section class="band" id="about"><div class="wrap section split"><img loading="lazy" src="/assets/3.webp" alt="${esc(t('install'))}" width="1000" height="1000"><div><div class="kicker">${t('about')}</div><h2>${t('story')}</h2><p>${t('body')}</p><p>${t('process')}</p><h3>${t('faq')}</h3>${[1, 2, 3, 4].map(n => `<details><summary>${t('q' + n)}</summary><p>${t('a' + n)}</p></details>`).join('')}</div></div></section>
<section class="wrap section split" id="warranty"><div><div class="kicker">${t('warranty')}</div><h2>${t('verify')}</h2><p>${t('hint')}</p><a class="help" href="#contact">${t('support')} ${arrow}</a></div>
<div><form id="lookup" autocomplete="off"><label>${t('warranty')}<select name="mode"><option value="serial">${t('serial')}</option><option value="order">${t('order')}</option></select></label><label><span id="idLabel">${t('serial')}</span><input required name="identifier" maxlength="64"></label><label hidden>${t('code')}<input name="code" disabled maxlength="32"></label><button class="primary btn">${t('check')}${arrow}</button><output aria-live="polite"></output></form><div id="emailslot"></div></div></section>
<section class="band" id="contact"><div class="wrap section split"><div><div class="kicker">${t('contact')}</div><h2>${t('request')}</h2><p>${local(settings, 'area') || esc(t('area'))}</p>${wa()}<p>${settings.phone ? `<a data-event="phone" href="tel:${esc(settings.phone)}">${t('phone')} · ${esc(settings.phone)}</a>` : ''}${settings.phone && settings.email ? '<br>' : ''}${settings.email ? `<a href="mailto:${esc(settings.email)}">${esc(settings.email)}</a>` : ''}</p>${!settings.whatsapp && !settings.phone ? `<small>${t('offline')}</small>` : ''}</div>
${enquiryForm}</div></section></main>`
  }

  const strings = Object.fromEntries(['success', 'invalid', 'missing', 'error', 'limit', 'demo', 'dates', 'support', 'emailMe', 'emailTo', 'emailSent', 'emailNone', 'consent', 'accept', 'decline', 'privacy'].map(k => [k, t(k)]))
  const consent = config.analytics.gaId
    ? `<div id="consent" role="dialog" aria-live="polite" aria-label="${esc(t('privacy'))}" hidden><p>${t('consent')} <a href="/${l}/privacy">${t('privacy')}</a></p><div class="actions"><button class="btn" data-consent="denied">${t('decline')}</button><button class="btn primary" data-consent="granted">${t('accept')}</button></div></div>`
    : ''

  const footer = `<footer class="wrap section">${logo}<div class="actions">${links}<a href="${anchor('warranty')}">${t('warranty')}</a><a href="/${l}/privacy">${t('privacy')}</a><a href="/${l}/terms">${t('terms')}</a></div><small>${t('generated')} · © ${new Date().getFullYear()} Kyrox PPF</small></footer>`

  return `<!doctype html><html lang="${l}"><head>${head}</head><body id="home"><a class="skip" href="#main">${t('skip')}</a>${header}${main}<div id="strings" hidden data-json="${esc(JSON.stringify(strings))}" data-lang="${l}"></div>${consent}${footer}</body></html>`
}

// ---- sitemap / robots / manifest ----------------------------------------------------------------
export function sitemapXml({ films, lastmod }) {
  const entry = (kind, slug, mod, priority) => {
    const locs = alternates(kind, slug)
    return languages.map(l => `<url><loc>${abs(pagePath(l, kind, slug))}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}<changefreq>${kind === 'home' ? 'weekly' : 'monthly'}</changefreq><priority>${priority}</priority>${locs.map(([x, href]) => `<xhtml:link rel="alternate" hreflang="${x}" href="${href}"/>`).join('')}</url>`).join('')
  }
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` +
    entry('home', '', lastmod, '1.0') + films.map(p => entry('product', p.slug, new Date(p.updatedAt).toISOString().slice(0, 10), '0.8')).join('') +
    entry('privacy', '', '', '0.3') + entry('terms', '', '', '0.3') + '</urlset>'
}

export const robotsTxt = () => `User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/
Disallow: /healthz

Sitemap: ${abs('/sitemap.xml')}
`

export const manifest = () => JSON.stringify({
  name: 'Kyrox PPF', short_name: 'Kyrox', description: translate(0)('description'), start_url: '/en/', scope: '/', display: 'standalone',
  background_color: '#0c0d0f', theme_color: '#0c0d0f', lang: 'en-IN',
  icons: [{ src: '/assets/mark.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }]
})
