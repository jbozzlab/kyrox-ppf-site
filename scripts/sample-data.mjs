// Realistic South Indian sample data for demos. Everything here is invented: names, numbers, orders.
// Emails use example.com (reserved, can never reach a real person). Phone numbers sit in a 90000 block
// that is not used for real subscribers in this pattern. All rows are tagged so `--remove` deletes only them.
import { addDays, todayIST } from '../src/lib/dates.mjs'

export const TAG = '[sample]'
const TERMS = {
  en: 'Covers yellowing, cracking, bubbling, peeling and staining of the film under normal use for 3 years from the installation date. Does not cover accident or stone-chip damage, damage from improper washing or harsh chemicals, repairs by anyone other than Kyrox, or film applied over repainted or damaged panels. Keep your serial ID and invoice to make a claim.',
  ta: 'பொருத்திய தேதியிலிருந்து 3 ஆண்டுகளுக்கு, சாதாரணப் பயன்பாட்டில் ஃபிலிம் மஞ்சளாதல், விரிசல், காற்றுக் குமிழ், உரிதல், கறை படிதல் ஆகியவற்றுக்கு வாரண்டி பொருந்தும். விபத்து, கல் தெறித்த சேதம், முறையற்ற கழுவுதல் அல்லது கடுமையான ரசாயனங்களால் ஏற்படும் சேதம், Kyrox அல்லாதோர் செய்த பழுது, மீண்டும் பெயின்ட் செய்த அல்லது சேதமடைந்த பகுதிகளில் ஒட்டிய ஃபிலிம் ஆகியவற்றுக்குப் பொருந்தாது. கோரிக்கை வைக்க சீரியல் ஐடி மற்றும் இன்வாய்ஸை வைத்திருங்கள்.',
  hi: 'इंस्टॉलेशन की तारीख से 3 साल तक सामान्य उपयोग में फ़िल्म के पीले पड़ने, दरार, बुलबुले, उखड़ने और दाग़ लगने पर वारंटी लागू है। दुर्घटना या पत्थर लगने से हुआ नुकसान, गलत तरीके से धोने या तेज़ रसायनों से हुआ नुकसान, Kyrox के अलावा किसी और द्वारा की गई मरम्मत, तथा दोबारा पेंट किए या क्षतिग्रस्त पैनलों पर लगी फ़िल्म शामिल नहीं हैं। क्लेम के लिए सीरियल आईडी और इनवॉइस संभालकर रखें।'
}

export const products = [
  {
    name: 'Kyrox Crystal', slug: 'kyrox-crystal', microns: 190, sortOrder: 0, image: '/assets/0.webp',
    i18n: {
      en: { finish: 'High gloss', alt: 'Clear gloss film on a blue car bonnet', summary: '3 years', features: 'Clear, high-gloss film that keeps the original paint colour and depth. Helps shield against stone chips, light scratches, bird droppings and everyday road wear.', terms: TERMS.en },
      ta: { finish: 'பளபளப்பு', alt: 'நீல நிற கார் பானட்டில் தெளிவான பளபளப்பு ஃபிலிம்', summary: '3 ஆண்டுகள்', features: 'பெயின்டின் நிறத்தையும் ஆழத்தையும் அப்படியே காட்டும் தெளிவான பளபளப்பு ஃபிலிம். சிறு கற்கள், லேசான கீறல்கள், பறவைக் கழிவு, அன்றாடத் தேய்மானம் ஆகியவற்றிலிருந்து காக்க உதவும்.', terms: TERMS.ta },
      hi: { finish: 'हाई ग्लॉस', alt: 'नीली कार के बोनट पर पारदर्शी ग्लॉस फ़िल्म', summary: '3 साल', features: 'पारदर्शी हाई-ग्लॉस फ़िल्म जो पेंट का रंग और गहराई बनाए रखती है। छोटे पत्थरों, हल्की खरोंचों, पक्षियों की बीट और रोज़ के घिसाव से बचाव में मदद करती है।', terms: TERMS.hi }
    }
  },
  {
    name: 'Kyrox Stealth', slug: 'kyrox-stealth', microns: 200, sortOrder: 1, image: '/assets/1.webp',
    i18n: {
      en: { finish: 'Satin matte', alt: 'Satin matte film on a silver rear panel', summary: '3 years', features: 'Satin matte film that turns a glossy car into a factory-style matte finish, with a soft, even sheen. Suited to SUVs and darker colours. Needs the care routine we explain at delivery.', terms: TERMS.en },
      ta: { finish: 'சாடின் மேட்', alt: 'வெள்ளி நிற பின்புறத்தில் சாடின் மேட் ஃபிலிம்', summary: '3 ஆண்டுகள்', features: 'பளபளப்பான காரை மென்மையான மேட் தோற்றத்துக்கு மாற்றும் சாடின் மேட் ஃபிலிம். SUV மற்றும் அடர் நிறங்களுக்குப் பொருத்தமானது. டெலிவரியின்போது சொல்லும் பராமரிப்பு முறையைப் பின்பற்ற வேண்டும்.', terms: TERMS.ta },
      hi: { finish: 'सैटिन मैट', alt: 'सिल्वर रियर पैनल पर सैटिन मैट फ़िल्म', summary: '3 साल', features: 'सैटिन मैट फ़िल्म जो चमकदार कार को फ़ैक्ट्री जैसा नरम मैट लुक देती है। SUV और गहरे रंगों के लिए उपयुक्त। डिलीवरी पर बताई गई देखभाल का पालन ज़रूरी है।', terms: TERMS.hi }
    }
  },
  {
    name: 'Kyrox Onyx', slug: 'kyrox-onyx', microns: 150, sortOrder: 2, image: '/assets/2.webp',
    i18n: {
      en: { finish: 'Piano black', alt: 'Black film on a side mirror cover', summary: '3 years', features: 'Deep gloss black film for mirror caps, pillars, roof rails, grille and other trim. Protects chrome and plastic trim from scratches and fading.', terms: TERMS.en },
      ta: { finish: 'பியானோ கருப்பு', alt: 'பக்கக் கண்ணாடி உறையில் கருப்பு ஃபிலிம்', summary: '3 ஆண்டுகள்', features: 'கண்ணாடி உறை, தூண்கள், ரூஃப் ரெயில், கிரில் போன்ற அலங்காரப் பகுதிகளுக்கான ஆழ்ந்த பளபளப்பு கருப்பு ஃபிலிம். குரோம் மற்றும் பிளாஸ்டிக் பகுதிகளைக் கீறல், நிறம் மங்குதலிலிருந்து காக்கும்.', terms: TERMS.ta },
      hi: { finish: 'पियानो ब्लैक', alt: 'साइड मिरर कवर पर काली फ़िल्म', summary: '3 साल', features: 'मिरर कैप, पिलर, रूफ़ रेल, ग्रिल और अन्य ट्रिम के लिए गहरी ग्लॉस ब्लैक फ़िल्म। क्रोम और प्लास्टिक ट्रिम को खरोंच और फीके पड़ने से बचाती है।', terms: TERMS.hi }
    }
  }
]

// ---- customers ------------------------------------------------------------------------------------
export const customers = [
  { key: 'karthik', name: 'Karthikeyan Subramanian', city: 'Chennai', email: 'karthikeyan.subramanian@example.com', phone: '+919000012847', language: 'ta' },
  { key: 'lakshmi', name: 'Lakshmi Narayanan', city: 'Coimbatore', email: 'lakshmi.narayanan@example.com', phone: '+919000024516', language: 'ta' },
  { key: 'arvind', name: 'Arvind Raghunathan', city: 'Bengaluru', email: 'arvind.raghunathan@example.com', phone: '+919000031275', language: 'en' },
  { key: 'fathima', name: 'Fathima Rahman', city: 'Kochi', email: 'fathima.rahman@example.com', phone: null, language: 'en' },
  { key: 'suresh', name: 'Suresh Babu Reddy', city: 'Hyderabad', email: null, phone: '+919000046093', language: 'en' },
  { key: 'meenakshi', name: 'Meenakshi Sundaram', city: 'Madurai', email: 'meenakshi.sundaram@example.com', phone: '+919000058321', language: 'ta' },
  { key: 'anand', name: 'Anand Krishnamurthy', city: 'Tiruchirappalli', email: 'anand.krishnamurthy@example.com', phone: '+919000067704', language: 'ta' },
  { key: 'divya', name: 'Divya Prabhakaran', city: 'Chennai', email: 'divya.prabhakaran@example.com', phone: '+919000079182', language: 'en' },
  { key: 'rajesh', name: 'Rajesh Nair', city: 'Thiruvananthapuram', email: 'rajesh.nair@example.com', phone: null, language: 'en' },
  { key: 'harini', name: 'Harini Venkatesh', city: 'Bengaluru', email: 'harini.venkatesh@example.com', phone: '+919000083650', language: 'en' },
  { key: 'ismail', name: 'Mohammed Ismail', city: 'Salem', email: null, phone: '+919000092437', language: 'ta' },
  { key: 'pradeep', name: 'Pradeep Gowda', city: 'Mysuru', email: 'pradeep.gowda@example.com', phone: '+919000015968', language: 'en' },
  { key: 'sivakumar', name: 'Sivakumar Palanisamy', city: 'Erode', email: 'sivakumar.palanisamy@example.com', phone: '+919000024079', language: 'ta' }
]

// ---- warranties (dates relative to today where the status matters) ----------------------------------
const today = todayIST()
const threeYears = d => addDays(`${Number(d.slice(0, 4)) + 3}${d.slice(4)}`, -1)
const expiringInstall = days => { const end = addDays(today, days), plus = addDays(end, 1); return `${Number(plus.slice(0, 4)) - 3}${plus.slice(4)}` }
const w = (order, customer, vehicle, films, installed, extra = {}) => ({ order, customer, vehicle, films, installed, start: installed, end: threeYears(installed), ...extra })

export const warranties = [
  w('KY-2024-0117', 'karthik', 'Hyundai Creta SX(O)', [['kyrox-crystal', 'KX-7A3F9C21B804']], '2024-03-09'),
  w('KY-2024-0142', 'lakshmi', 'Toyota Innova Hycross ZX', [['kyrox-crystal', 'KX-2D68E05A91C7'], ['kyrox-onyx', 'KX-B41C7E92D036']], '2024-06-21'),
  w('KY-2025-0008', 'arvind', 'Mahindra Thar LX Hard Top', [['kyrox-stealth', 'KX-95E2A7C4130B']], '2025-01-18'),
  w('KY-2025-0036', 'fathima', 'Kia Carens Luxury Plus', [['kyrox-crystal', 'KX-0C5B83F6E7A2']], '2025-02-27'),
  w('KY-2025-0071', 'suresh', 'Skoda Slavia Style', [['kyrox-crystal', 'KX-E8174D09B35C']], '2025-05-14'),
  w('KY-2025-0094', 'meenakshi', 'Tata Harrier Fearless', [['kyrox-stealth', 'KX-63AF0B7D58E1']], '2025-08-02'),
  // ends in ~25 days: shows up in "expiring soon"
  w('KY-2024-0009', 'anand', 'Honda City ZX', [['kyrox-crystal', 'KX-D2907C5E4A18']], addDays(addDays(today, 25), -(3 * 365 + 1)).replace(/^(\d{4})-(\d\d)-(\d\d)$/, (_, y, m, d) => `${Number(y)}-${m}-${d}`)),
  // already expired
  w('KY-2023-0063', 'ismail', 'Maruti Suzuki Brezza ZXi', [['kyrox-crystal', 'KX-4B1E68A3C9D5']], '2023-02-10'),
  w('KY-2026-0019', 'divya', 'Mahindra XUV700 AX7', [['kyrox-stealth', 'KX-F7A3519D20C6'], ['kyrox-onyx', 'KX-19C84E7B6A03']], '2026-03-05'),
  w('KY-2026-0044', 'harini', 'Kia Seltos GTX+', [['kyrox-crystal', 'KX-8E40B2D7A15F']], '2026-09-20'),
  // revoked: film removed and panel repainted
  w('KY-2025-0102', 'pradeep', 'Toyota Fortuner Legender', [['kyrox-crystal', 'KX-A63D91F40E78']], '2025-09-12', { status: 'revoked', notes: `${TAG} Revoked after bonnet repaint at a third-party shop (customer informed by phone).` }),
  // upcoming: installation booked in two days
  w('KY-2026-0078', 'sivakumar', 'Volkswagen Virtus GT Line', [['kyrox-stealth', 'KX-5C2E7B13D9A4']], addDays(today, 2))
]

// ---- enquiries --------------------------------------------------------------------------------------
// daysAgo / hour place them in the last six weeks (IST). `stage` spreads across the pipeline.
export const enquiries = [
  { name: 'Vignesh Kumar', city: 'Chennai', reach: '+919000103426', vehicle: 'Hyundai Creta N Line', interest: 'Kyrox Crystal', language: 'en', stage: 'new', daysAgo: 0, hour: 9, source: 'google', message: 'Just took delivery of my Creta last week. I want full front PPF (bonnet, bumper, fenders, mirrors). What is the cost and how many days will it take? I stay in Velachery.' },
  { name: 'Sowmya Ramesh', city: 'Bengaluru', reach: 'sowmya.ramesh@example.com', vehicle: 'Tata Nexon EV Empowered', interest: 'Kyrox Crystal', language: 'en', stage: 'new', daysAgo: 0, hour: 7, source: 'instagram.com', message: 'Saw your work on Instagram. Do you do a studio visit in Whitefield / Marathahalli? Looking for full-body gloss PPF.' },
  { name: 'ஹரிஹரன் முருகேசன்', city: 'Madurai', reach: '+919000118572', vehicle: 'Mahindra XUV700 AX5', interest: 'Kyrox Crystal', language: 'ta', stage: 'new', daysAgo: 1, hour: 20, source: '', message: 'புதிய XUV700-க்கு முழு PPF போட வேண்டும். மதுரையில் இன்ஸ்டாலேஷன் வசதி இருக்கிறதா? விலை எவ்வளவு ஆகும்?' },
  { name: 'Thomas Mathew', city: 'Kochi', reach: 'thomas.mathew@example.com', vehicle: 'Toyota Fortuner 4x4', interest: 'Kyrox Stealth', language: 'en', stage: 'new', daysAgo: 2, hour: 15, source: 'google', message: 'Interested in satin matte for a white Fortuner. Can I see a sample panel before deciding? Also, is the warranty valid if I wash it at a regular service centre?' },
  { name: 'Keerthana Balasubramanian', city: 'Coimbatore', reach: '+919000124790', vehicle: 'Kia Seltos HTX', interest: '', language: 'en', stage: 'new', daysAgo: 3, hour: 11, source: 'facebook.com', message: 'Please call me after 6 pm. Want to know the difference between gloss and matte for a grey Seltos.' },
  { name: 'Srinivasa Rao', city: 'Hyderabad', reach: '+919000131865', vehicle: 'Mahindra Thar Roxx', interest: 'Kyrox Stealth', language: 'hi', stage: 'contacted', daysAgo: 4, hour: 18, source: 'instagram.com', message: 'मुझे अपनी नई Thar के लिए मैट PPF चाहिए। हैदराबाद में इंस्टॉलेशन कहाँ होता है? कीमत और समय बताइए।', notes: 'Called on 6 pm, prefers Hindi. Will send photos of the car. Follow up Saturday.' },
  { name: 'Priyadharshini Selvam', city: 'Chennai', reach: 'priyadharshini.selvam@example.com', vehicle: 'Honda City ZX', interest: 'Kyrox Crystal', language: 'en', stage: 'contacted', daysAgo: 6, hour: 12, source: 'google', message: 'My City is 2 years old with a few swirl marks. Is PPF still worth it, or should I do ceramic coating first?', notes: 'Explained PPF over paint correction. Sent quote on email.' },
  { name: 'Muthukumar Rajendran', city: 'Tiruchirappalli', reach: '+919000147203', vehicle: 'Toyota Innova Crysta', interest: 'Kyrox Onyx', language: 'ta', stage: 'contacted', daysAgo: 8, hour: 10, source: '', message: 'Innova-வில் கிரில், மிரர் கேப் மற்றும் தூண்களுக்கு மட்டும் கருப்பு ஃபிலிம் போட முடியுமா? அதற்கு தனி விலை உண்டா?', notes: 'Trim-only job. Quoted for Onyx on grille, mirrors and pillars.' },
  { name: 'Abhishek Shetty', city: 'Mangaluru', reach: 'abhishek.shetty@example.com', vehicle: 'Skoda Kushaq Monte Carlo', interest: 'Kyrox Crystal', language: 'en', stage: 'contacted', daysAgo: 9, hour: 16, source: 'google', message: 'We do a lot of highway driving to Bengaluru. Is front-end PPF enough? Do you have a partner in Mangaluru?', notes: 'No Mangaluru studio yet. Offered Bengaluru slot.' },
  { name: 'Nithya Anand', city: 'Bengaluru', reach: '+919000159438', vehicle: 'Mercedes-Benz GLA 200', interest: 'Kyrox Crystal', language: 'en', stage: 'qualified', daysAgo: 12, hour: 19, source: 'instagram.com', message: 'Looking for full-body clear PPF on a white GLA. Budget is flexible but I need it done within the next 2 weeks before a trip.', notes: 'Booked inspection on Saturday morning. Deposit not taken yet.' },
  { name: 'Ganesh Pillai', city: 'Thiruvananthapuram', reach: 'ganesh.pillai@example.com', vehicle: 'Hyundai Verna SX(O)', interest: 'Kyrox Crystal', language: 'en', stage: 'qualified', daysAgo: 15, hour: 13, source: 'google', message: 'Is there any studio in Trivandrum? If not, I can bring the car to Coimbatore for two days.', notes: 'Will travel to Coimbatore. Waiting for date confirmation.' },
  { name: 'Vasanthi Chandrasekaran', city: 'Salem', reach: '+919000163819', vehicle: 'Maruti Suzuki Grand Vitara', interest: 'Kyrox Stealth', language: 'ta', stage: 'qualified', daysAgo: 18, hour: 17, source: '', message: 'சாடின் மேட் ஃபிலிம் போட்டால் தினசரி கழுவ வேண்டிய முறை என்ன? பராமரிப்புச் செலவு அதிகமா?', notes: 'Sent care guide on WhatsApp. Likely to book next week.' },
  { name: 'Ramakrishnan Iyer', city: 'Chennai', reach: '+919000172564', vehicle: 'BMW 3 Series 330Li', interest: 'Kyrox Crystal', language: 'en', stage: 'closed', daysAgo: 25, hour: 11, source: 'google', message: 'Need full PPF for a black 330Li. Please share past work in Chennai and the warranty terms.', notes: 'Installed. Warranty issued under KY order. Customer happy.' },
  { name: 'Deepa Narayanaswamy', city: 'Mysuru', reach: 'deepa.narayanaswamy@example.com', vehicle: 'Kia Carens Prestige', interest: 'Kyrox Crystal', language: 'en', stage: 'closed', daysAgo: 31, hour: 14, source: 'facebook.com', message: 'Do you cover only the front or can we do roof and pillars too? We are planning a trip to Ooty.', notes: 'Went with another installer nearer home. Closed.' },
  { name: 'Selvaraj Ponnusamy', city: 'Erode', reach: '+919000185347', vehicle: 'Tata Harrier XZA+', interest: 'Kyrox Stealth', language: 'ta', stage: 'closed', daysAgo: 38, hour: 9, source: '', message: 'ஹாரியர் காருக்கு மேட் ஃபினிஷ் வேண்டும். ஈரோடு அல்லது கோவைக்கு வந்து செய்ய முடியுமா?', notes: 'Car delivered at Coimbatore studio. Job completed.' },
  { name: 'Ravi Teja Chowdary', city: 'Visakhapatnam', reach: '+919000196021', vehicle: 'MG Hector Sharp', interest: 'Kyrox Crystal', language: 'en', stage: 'closed', daysAgo: 42, hour: 20, source: 'instagram.com', message: 'Is there a franchise or approved installer in Vizag? If not, how do you handle outstation cars?', notes: 'Outstation not possible for now. Asked to check again next quarter.' },
  { name: 'Marketing Team', city: 'Delhi', reach: 'seo.services@example.com', vehicle: 'n/a', interest: '', language: 'en', stage: 'spam', daysAgo: 20, hour: 3, source: '', message: 'We can rank your website on the first page of Google in 30 days. Reply for our packages.' }
]
