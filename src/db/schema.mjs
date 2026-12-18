// Drizzle ORM schema for Supabase PostgreSQL.
// Row Level Security, the auth.users foreign key, storage bucket and pg_cron jobs live in supabase/setup.sql.
import { sql } from 'drizzle-orm'
import {
  pgTable, pgEnum, integer, text, boolean, timestamp, date, jsonb, uuid, primaryKey, index, uniqueIndex, check
} from 'drizzle-orm/pg-core'

export const userRole = pgEnum('user_role', ['super_admin', 'admin', 'staff'])
export const language = pgEnum('language', ['en', 'ta', 'hi'])
export const productState = pgEnum('product_state', ['draft', 'published', 'archived'])
export const enquiryStage = pgEnum('enquiry_stage', ['new', 'contacted', 'qualified', 'closed', 'spam'])
export const warrantyStatus = pgEnum('warranty_status', ['issued', 'revoked'])
export const emailKind = pgEnum('email_kind', ['warranty', 'enquiry_alert', 'enquiry_ack', 'test'])
export const emailStatus = pgEnum('email_status', ['queued', 'accepted', 'delivered', 'delayed', 'bounced', 'complained', 'failed'])
export const emailTrigger = pgEnum('email_trigger', ['admin', 'site', 'system'])

const stamps = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}

/** Staff profiles. `id` equals the Supabase Auth user id (FK to auth.users is added in supabase/setup.sql). */
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  username: text('username').notNull(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  role: userRole('role').notNull().default('staff'),
  active: boolean('active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  ...stamps
}, t => [
  uniqueIndex('profiles_username_key').on(sql`lower(${t.username})`),
  check('profiles_username_format', sql`${t.username} ~ '^[a-z0-9._-]{3,32}$'`)
])

export const products = pgTable('products', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  state: productState('state').notNull().default('draft'),
  imageUrl: text('image_url').notNull(),
  imagePath: text('image_path'), // object path inside the storage bucket (null for bundled /assets images)
  microns: integer('microns').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  version: integer('version').notNull().default(1),
  ...stamps
}, t => [
  uniqueIndex('products_slug_key').on(t.slug),
  index('products_state_sort_idx').on(t.state, t.sortOrder),
  check('products_microns_range', sql`${t.microns} between 1 and 9999`)
])

export const productTranslations = pgTable('product_translations', {
  productId: integer('product_id').notNull().references(() => products.id, { onDelete: 'cascade' }),
  lang: language('lang').notNull(),
  finish: text('finish').notNull().default(''),
  alt: text('alt').notNull().default(''),
  summary: text('summary').notNull().default(''),
  features: text('features').notNull().default(''),
  terms: text('terms').notNull().default('')
}, t => [primaryKey({ columns: [t.productId, t.lang] })])

export const customers = pgTable('customers', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  city: text('city').notNull().default(''),
  email: text('email'),
  phone: text('phone'),
  language: language('language').notNull().default('en'),
  notes: text('notes').notNull().default(''),
  version: integer('version').notNull().default(1),
  ...stamps
}, t => [
  index('customers_email_idx').on(sql`lower(${t.email})`),
  index('customers_phone_idx').on(t.phone),
  check('customers_contact', sql`${t.email} is not null or ${t.phone} is not null`)
])

export const enquiries = pgTable('enquiries', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  city: text('city').notNull(),
  reach: text('reach').notNull(), // phone or email as typed by the visitor
  reachType: text('reach_type').notNull().default('phone'), // 'email' | 'phone'
  vehicle: text('vehicle').notNull(),
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  interest: text('interest').notNull().default(''), // product name snapshot
  message: text('message').notNull().default(''),
  language: language('language').notNull().default('en'),
  stage: enquiryStage('stage').notNull().default('new'),
  notes: text('notes').notNull().default(''),
  assignedTo: uuid('assigned_to').references(() => profiles.id, { onDelete: 'set null' }),
  source: text('source').notNull().default(''), // utm_source / referrer host
  ipHash: text('ip_hash').notNull().default(''),
  version: integer('version').notNull().default(1),
  ...stamps
}, t => [
  index('enquiries_stage_created_idx').on(t.stage, t.createdAt),
  index('enquiries_created_idx').on(t.createdAt)
])

export const warranties = pgTable('warranties', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  orderId: text('order_id').notNull(),
  serial: text('serial').notNull(),
  verificationCode: text('verification_code').notNull(), // shared by every film on the same order
  productId: integer('product_id').references(() => products.id, { onDelete: 'set null' }),
  productName: text('product_name').notNull(), // snapshot: independent of later catalogue edits
  customerId: integer('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  vehicle: text('vehicle').notNull().default(''),
  installedOn: date('installed_on', { mode: 'string' }).notNull(),
  startsOn: date('starts_on', { mode: 'string' }).notNull(),
  endsOn: date('ends_on', { mode: 'string' }).notNull(),
  status: warrantyStatus('status').notNull().default('issued'),
  terms: jsonb('terms').$type().notNull().default(sql`'{}'::jsonb`), // { en, ta, hi } snapshot
  notes: text('notes').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  version: integer('version').notNull().default(1),
  createdBy: uuid('created_by').references(() => profiles.id, { onDelete: 'set null' }),
  ...stamps
}, t => [
  uniqueIndex('warranties_serial_key').on(t.serial),
  index('warranties_order_idx').on(t.orderId),
  index('warranties_ends_idx').on(t.endsOn),
  index('warranties_customer_idx').on(t.customerId),
  check('warranties_dates', sql`${t.installedOn} <= ${t.startsOn} and ${t.startsOn} <= ${t.endsOn}`)
])

export const warrantyHistory = pgTable('warranty_history', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  warrantyId: integer('warranty_id').notNull().references(() => warranties.id, { onDelete: 'cascade' }),
  version: integer('version').notNull(),
  snapshot: jsonb('snapshot').notNull(),
  changedBy: uuid('changed_by').references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [index('warranty_history_idx').on(t.warrantyId, t.version)])

export const emailLog = pgTable('email_log', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  kind: emailKind('kind').notNull(),
  trigger: emailTrigger('trigger').notNull().default('system'),
  warrantyId: integer('warranty_id').references(() => warranties.id, { onDelete: 'set null' }),
  enquiryId: integer('enquiry_id').references(() => enquiries.id, { onDelete: 'set null' }),
  toEmail: text('to_email').notNull(),
  language: language('language').notNull().default('en'),
  subject: text('subject').notNull(),
  providerId: text('provider_id'),
  status: emailStatus('status').notNull().default('queued'),
  error: text('error'),
  sentBy: uuid('sent_by').references(() => profiles.id, { onDelete: 'set null' }),
  ...stamps
}, t => [
  index('email_log_created_idx').on(t.createdAt),
  index('email_log_warranty_idx').on(t.warrantyId),
  index('email_log_provider_idx').on(t.providerId)
])

export const auditLog = pgTable('audit_log', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  actorId: uuid('actor_id'),
  actorName: text('actor_name').notNull().default('system'),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  entityId: text('entity_id').notNull().default(''),
  meta: jsonb('meta').notNull().default(sql`'{}'::jsonb`),
  ip: text('ip').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
}, t => [index('audit_log_created_idx').on(t.createdAt), index('audit_log_entity_idx').on(t.entity, t.entityId)])

/** Single-row table (id is always 1) holding business details and legal copy. */
export const siteSettings = pgTable('site_settings', {
  id: integer('id').primaryKey().default(1),
  whatsapp: text('whatsapp').notNull().default(''),
  phone: text('phone').notNull().default(''),
  email: text('email').notNull().default(''),
  instagram: text('instagram').notNull().default(''),
  facebook: text('facebook').notNull().default(''),
  youtube: text('youtube').notNull().default(''),
  street: text('street').notNull().default(''),
  city: text('city').notNull().default(''),
  region: text('region').notNull().default(''),
  postcode: text('postcode').notNull().default(''),
  hours: text('hours').notNull().default(''),
  area: jsonb('area').$type().notNull().default(sql`'{}'::jsonb`),
  privacy: jsonb('privacy').$type().notNull().default(sql`'{}'::jsonb`),
  terms: jsonb('terms').$type().notNull().default(sql`'{}'::jsonb`),
  updatedBy: uuid('updated_by'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
}, t => [check('site_settings_single_row', sql`${t.id} = 1`)])

/** Daily conversion counters (WhatsApp tap, phone tap, enquiry form, warranty checks...). */
export const conversionEvents = pgTable('conversion_events', {
  event: text('event').notNull(),
  day: date('day', { mode: 'string' }).notNull().defaultNow(),
  count: integer('count').notNull().default(0)
}, t => [primaryKey({ columns: [t.event, t.day] })])

/** Fixed-window rate limiter shared by every app instance. */
export const rateLimits = pgTable('rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull()
}, t => [index('rate_limits_reset_idx').on(t.resetAt)])
