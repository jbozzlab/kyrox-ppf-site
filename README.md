# Kyrox PPF — website, warranty check and admin dashboard

Multilingual (English / தமிழ் / हिंदी) paint-protection-film site with a public warranty checker, an enquiry form and a staff dashboard.

| Concern | Technology |
| --- | --- |
| Database | **Supabase PostgreSQL**, accessed through **Drizzle ORM** (`src/db/schema.mjs`, migrations in `drizzle/`) |
| Staff sign-in | **Supabase Auth** (username + password; usernames map to Supabase email/password accounts) |
| Product images | **Supabase Storage** (public bucket `kyrox-ppf-product-images`, uploads only through the server) |
| Email | **Resend** (warranty emails from the dashboard *and* the public warranty check, enquiry alerts, auto-replies, delivery webhooks) |
| Analytics | **Google Analytics 4** with Consent Mode v2 and a cookie banner, plus first-party conversion counters |
| Housekeeping | Row Level Security, `pg_cron` clean-up jobs, `updated_at` triggers (`supabase/setup.sql`) |
| Runtime | Node.js ≥ 22.9, plain `node:http` server, no build step |

## 1. Run it locally in 30 seconds (no accounts needed)

```powershell
npm install
npm run local
```

Opens a fully working copy with an in-memory Postgres (PGlite) and fake Supabase/Resend: <http://localhost:3000/en/> and <http://localhost:3000/admin> (user `admin`, password `Kyrox-Local-123`). Sent emails are listed at `/__fake/outbox`. Demo warranty: serial `DEMO-001`, or order `KY-1001` + code `DEMO2026`. **For trying the UI only; nothing is saved.**

`npm test` runs the end-to-end suite (real HTTP server, real Postgres engine via PGlite, fake Supabase and Resend).

## 2. Connect the real services

### 2.1 Supabase
1. Create a project at <https://supabase.com> (free tier is enough).
2. **Project Settings → Database → Connection string**: copy the *Transaction pooler* URL into `DATABASE_URL` (port 6543) and the *Session pooler* URL into `DIRECT_URL` (port 5432).
3. **Project Settings → API**: copy the Project URL into `SUPABASE_URL`, the publishable/anon key into `SUPABASE_ANON_KEY`, the secret/service-role key into `SUPABASE_SERVICE_ROLE_KEY`. The service key stays on the server only.
4. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up" (staff are created by a super admin). Even if it stayed on, a sign-up without a `profiles` row cannot use the dashboard.
5. Create the schema, policies, storage bucket and cron jobs:
   ```powershell
   npm run db:migrate
   ```
6. Optional but recommended: **Authentication → Settings → Multi-factor** (TOTP) and Supabase **custom SMTP** pointing at Resend if you later add self-service password reset.

### 2.2 The two admin users
Edit `.env`: `ADMIN1_*` and `ADMIN2_*` already contain usernames (`kyroxadmin1`, `kyroxadmin2`) and **generated strong passwords**. Add the two real email addresses (`ADMIN1_EMAIL`, `ADMIN2_EMAIL`), then:
```powershell
npm run db:seed
```
Both are created as **super admins** in Supabase Auth with a matching `profiles` row. Sign in at `/admin`, change the passwords under **My account**, then delete the `ADMIN*_PASSWORD` lines from `.env`. Re-running the seed never overwrites existing users (`--reset-passwords` resets them from `.env`). `npm run db:seed:demo` additionally loads a sample catalogue (never use in production).

Roles: **super admin** (everything + staff users), **admin** (content, settings, delete, audit log), **staff** (enquiries, customers, warranties, emailing).

### 2.3 Resend (email)
1. Create an account at <https://resend.com>, **add and verify your sending domain** (SPF + DKIM), create an API key.
2. Set `RESEND_API_KEY`, `EMAIL_FROM` (an address on the verified domain), `EMAIL_REPLY_TO`, and `ENQUIRY_NOTIFY_TO` (who gets an email for every new enquiry).
3. In Resend → **Webhooks** add `https://YOUR-DOMAIN/api/webhooks/resend` (events: sent, delivered, delivery_delayed, bounced, complained, failed) and put the signing secret in `RESEND_WEBHOOK_SECRET`. The **Email log** then shows real delivery status.
4. Dashboard → **Settings → Integrations → Send a test email**.

### 2.4 Google Analytics + Search Console
1. GA4: create a property and a Web data stream, put the `G-XXXXXXXXXX` id in `GA_MEASUREMENT_ID`. Analytics only runs after the visitor accepts the cookie banner (Consent Mode v2, IP anonymisation, no ad signals). Custom events: `whatsapp_click`, `phone_click`, `generate_lead`, `warranty_check`, `warranty_email_request`, `language_change`. Mark `generate_lead` as a key event in GA.
2. Search Console: add the domain, set `GOOGLE_SITE_VERIFICATION`, submit `https://YOUR-DOMAIN/sitemap.xml`. Do the same in Bing Webmaster Tools (`BING_SITE_VERIFICATION`).

## 3. What was added for search visibility
Server-rendered HTML in three languages with per-page `<title>`/description, canonical URLs, `hreflang` (+ `x-default`), Open Graph/Twitter cards, JSON-LD (`Organization`, `WebSite`, `AutomotiveBusiness` when an address is set, `FAQPage`, `ItemList`, `Product`, `BreadcrumbList`), an individual indexable page for every published film (`/en/products/<slug>`), `sitemap.xml` with language alternates, `robots.txt` (admin/API excluded), web manifest, Brotli/gzip, ETag/304, immutable-friendly caching, preloaded hero image, non-blocking fonts, skip link, proper 404 (`noindex`) and 301 canonicalisation of trailing slashes. Fill **Settings → Business address / social links** so Google can show local business details.

SEO content to-do (not code): add real prices or a price range only when approved; collect genuine customer reviews before adding review markup; create a Google Business Profile that links to the site; add one landing page per service city you actually serve.

## 4. Deploying
### Vercel
`src/app.mjs` default-exports the request handler and `vercel.json` sets static caching; `public/` is served from Vercel's CDN. In Project Settings → Environment Variables add everything from `.env.example`, plus:
- `DATABASE_POOL_MAX=1` (each serverless instance should hold one connection) and keep `DATABASE_URL` on the **transaction pooler** (port 6543).
- `TRUST_PROXY=1`, `SITE_URL=https://your-domain`, `NODE_ENV=production`.

Run `npm run db:migrate` and `npm run db:seed` from your own machine (they are not part of the Vercel build).

### Any other Node host
Any Node host works (Render, Railway, Fly.io, a VPS). A `Dockerfile` is included.

1. Set every variable from `.env.example` in the host's secret manager (`NODE_ENV=production`, `SITE_URL=https://…`, `TRUST_PROXY=1`, …). The app **refuses to start in production** if the database, Supabase keys, https `SITE_URL` or `APP_SECRET` are missing.
2. Release command: `npm run db:migrate` (safe to repeat). First time only: `npm run db:seed`.
3. Start command: `node src/server.mjs`. Health checks: `/healthz` (process) and `/readyz` (database).
4. Point DNS at the host and serve it over HTTPS (HSTS is sent automatically).
5. Check `/robots.txt`, `/sitemap.xml`, sign in at `/admin`, send a test email, submit a test enquiry and a warranty check.

Backups: Supabase free tier has no point-in-time recovery. Schedule a nightly `pg_dump "$DIRECT_URL" | gzip` (cron/GitHub Action) to storage you control and test a restore.

## 5. Security notes
- Secrets exist only in environment variables; `.env` is git-ignored. Only `GA_MEASUREMENT_ID` and the site URL appear in HTML.
- Admin sessions are Supabase JWTs in `HttpOnly`, `SameSite=Strict`, `Secure` cookies; mutations also require the exact `Origin` and JSON content type. Disabling a user locks them out immediately.
- Every table has Row Level Security enabled and `anon`/`authenticated` grants revoked, except the read-only public catalogue (`products`, `product_translations`, `site_settings`). All other access goes through the server.
- Rate limits (stored in Postgres, shared by all instances): login, lookups, enquiries, events, emails; honeypot on the enquiry form; strict CSP (no inline scripts), HSTS, `nosniff`, frame denial, permissions policy.
- The order **verification code is never emailed from the public site** (otherwise one serial could unlock the rest of an order). Staff may include it from the dashboard.
- Uploads are validated by magic bytes, limited to 4 MB JPEG/PNG/WebP (Vercel's request limit is 4.5 MB), stored under random names; only images from your bucket or `/assets` can be used on products.
- CSV exports neutralise spreadsheet formula injection. Every change is recorded in **Activity log**; warranty edits keep a version history.
- IPs are stored only as keyed hashes on enquiries.

## 6. Project layout
```
src/                server (config, db/, routes/, services/, views/, i18n/, lib/)
public/assets/      public CSS/JS/images (served by Vercel's CDN); public/assets/admin/ is the dashboard SPA
drizzle/            generated SQL migrations   (npm run db:generate after editing src/db/schema.mjs)
supabase/setup.sql  RLS, storage bucket, triggers, pg_cron (idempotent)
scripts/            migrate, seed, offline local demo
test/               end-to-end tests and fakes
_legacy-sqlite/     the previous SQLite version, kept for reference (not used)
```

## 7. Before you go live
- [ ] Review the English, Tamil and Hindi copy and the privacy/terms text (Settings → Public text); replace sample specs and terms in demo products.
- [ ] Set WhatsApp/phone/public email and the business address in Settings.
- [ ] Confirm image rights; replace illustrative AI images if needed.
- [ ] Verify the Resend domain, webhook and a real warranty email in each language.
- [ ] Change both admin passwords and enable MFA on your Supabase, Resend, GitHub and host accounts.
- [ ] Submit the sitemap, check the Lighthouse/PageSpeed report on the live URL, test on a real phone.
