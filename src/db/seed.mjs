import { eq, sql } from 'drizzle-orm'
import { db } from './client.mjs'
import { products, siteSettings, warranties } from './schema.mjs'
import * as repo from './repo.mjs'
import { languages, translate } from '../i18n/copy.mjs'

/** Create the settings row (with starter legal copy in all languages) if it does not exist yet. */
export async function seedSettings() {
  const [row] = await db.select({ id: siteSettings.id }).from(siteSettings).where(eq(siteSettings.id, 1))
  if (row) return false
  const per = key => Object.fromEntries(languages.map((l, i) => [l, translate(i)(key)]))
  await db.insert(siteSettings).values({ id: 1, area: per('area'), privacy: per('policy'), terms: per('a4') })
  return true
}

/** Sample catalogue + demo warranties (serial DEMO-001/002, order KY-1001, code DEMO2026). Never use in production. */
export async function seedDemo() {
  const [existing] = await db.select({ n: sql`count(*)::int` }).from(products)
  if (existing.n > 0) return false
  const finishes = [['High gloss', 'பளபளப்பு', 'हाई ग्लॉस'], ['Satin matte', 'மேட்', 'सैटिन मैट'], ['Piano black', 'கருப்பு பளபளப்பு', 'पियानो ब्लैक']]
  const features = [
    ['Clear film for a reflective finish', 'ஒளியைப் பிரதிபலிக்கும் தெளிவான ஃபிலிம்', 'चमक के लिए पारदर्शी फ़िल्म'],
    ['Diffuse reflections with a soft sheen', 'மென்மையான ஒளிர்வு', 'हल्की चमक और नरम प्रतिबिंब'],
    ['Opaque black for contrasting trim', 'அலங்காரப் பகுதிகளுக்கான கருப்பு ஃபிலிம்', 'ट्रिम के लिए अपारदर्शी काली फ़िल्म']
  ]
  const alts = [['Blue bonnet', 'நீல பானட்', 'नीला बोनट'], ['Silver rear panel', 'வெள்ளி நிற பின்புறம்', 'सिल्वर पिछला पैनल'], ['Black side mirror', 'கருப்பு பக்கக் கண்ணாடி', 'काला साइड मिरर']]
  const summary = ['3 years', '3 ஆண்டுகள்', '3 साल']
  const terms = ['Sample only. Covers film separation. Accident damage excluded.', 'மாதிரி மட்டும். படலம் பிரிவதற்கு மட்டும். விபத்துச் சேதம் சேராது.', 'केवल नमूना। परत अलग होना शामिल है। दुर्घटना से नुकसान शामिल नहीं है।']
  const names = ['Kyrox Crystal', 'Kyrox Stealth', 'Kyrox Onyx']
  const saved = []
  for (let j = 0; j < 3; j++) {
    const i18n = Object.fromEntries(languages.map((l, i) => [l, { finish: finishes[j][i], alt: alts[j][i], summary: summary[i], features: features[j][i], terms: terms[i] }]))
    saved.push(await repo.saveProduct({ name: names[j], slug: '', state: 'published', imageUrl: `/assets/${j}.webp`, imagePath: null, microns: 180 + 10 * j, sortOrder: j, i18n }))
  }
  const customer = await repo.saveCustomer({ name: 'Demo Customer', city: 'Chennai', email: 'demo.customer@example.org', phone: null, language: 'en', notes: 'Sample record' })
  for (let j = 0; j < 2; j++) {
    const p = saved[j]
    await repo.saveWarranty({
      orderId: 'KY-1001', productId: p.id, customerId: customer.id, vehicle: 'Sample hatchback', installedOn: '2026-01-01', startsOn: '2026-01-01', endsOn: '2028-12-31', status: 'issued', notes: 'Demo',
      terms: Object.fromEntries(languages.map(l => [l, p.i18n[l].terms]))
    }, null, null, { seedSerial: `DEMO-00${j + 1}`, isDemo: true, code: 'DEMO2026' })
  }
  return true
}

export const hasDemoData = async () => !!(await db.select({ id: warranties.id }).from(warranties).where(eq(warranties.isDemo, true)).limit(1))[0]
