const IST_OFFSET_MS = 19_800_000 // UTC+05:30

/** Today's calendar date (YYYY-MM-DD) in Indian Standard Time. */
export const todayIST = (now = Date.now()) => new Date(now + IST_OFFSET_MS).toISOString().slice(0, 10)

export const addDays = (isoDate, days) => {
  const d = new Date(isoDate + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const isValidDate = s =>
  typeof s === 'string' && /^20\d\d-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().startsWith(s)

/** Derived coverage status. The end date is inclusive. */
export function coverageStatus(w, today = todayIST()) {
  if (w.status === 'revoked') return 'revoked'
  if (today < w.startsOn) return 'pending'
  if (today > w.endsOn) return 'expired'
  return 'active'
}

export const fmtDate = (iso, lang = 'en') => {
  if (!iso) return ''
  const locale = { en: 'en-IN', ta: 'ta-IN', hi: 'hi-IN' }[lang] || 'en-IN'
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))
}
