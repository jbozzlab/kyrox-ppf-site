-- =====================================================================================
-- Supabase-specific setup for Kyrox PPF. Idempotent: safe to run many times.
-- Applied automatically by `npm run db:migrate` (after the Drizzle migrations), or paste into
-- the Supabase SQL editor. Requires the Drizzle tables to exist first.
-- =====================================================================================

-- 1. Staff profiles belong to Supabase Auth users ---------------------------------------
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_id_auth_users_fk') then
    alter table public.profiles
      add constraint profiles_id_auth_users_fk
      foreign key (id) references auth.users (id) on delete cascade;
  end if;
end $$;

-- 2. Row Level Security: deny by default ---------------------------------------------------
-- The Node server connects with the database owner role (bypasses RLS) and enforces roles itself.
-- RLS + revoked grants make sure nobody can read or write through the public Supabase API with the anon key.
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename not like '\_\_drizzle%' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;

-- Public, read-only catalogue (lets you use the Supabase REST API / client libraries for the public data).
grant select on public.products, public.product_translations, public.site_settings to anon, authenticated;
grant select on public.profiles to authenticated;

drop policy if exists "published products are public" on public.products;
create policy "published products are public" on public.products
  for select to anon, authenticated using (state = 'published');

drop policy if exists "translations of published products are public" on public.product_translations;
create policy "translations of published products are public" on public.product_translations
  for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.state = 'published'));

drop policy if exists "site settings are public" on public.site_settings;
create policy "site settings are public" on public.site_settings
  for select to anon, authenticated using (true);

drop policy if exists "staff can read their own profile" on public.profiles;
create policy "staff can read their own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

-- 3. Keep updated_at honest even for manual SQL edits -------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles','products','customers','enquiries','warranties','email_log'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- 4. Storage: public bucket for product images (uploads only through the server / service role) ---
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kyrox-ppf-product-images', 'kyrox-ppf-product-images', true, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
-- No insert/update/delete policies on storage.objects: anon and authenticated users cannot write.
-- Objects in a public bucket are readable by URL; the bucket cannot be listed by anon (no select policy).

-- 5. Housekeeping with pg_cron (free tier) ------------------------------------------------
do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('kyrox-prune-rate-limits', '17 * * * *',
    $job$ delete from public.rate_limits where reset_at < now() - interval '1 hour' $job$);
  perform cron.schedule('kyrox-prune-spam-enquiries', '30 3 * * *',
    $job$ delete from public.enquiries where stage = 'spam' and created_at < now() - interval '90 days' $job$);
  perform cron.schedule('kyrox-prune-email-log', '45 3 * * 0',
    $job$ delete from public.email_log where created_at < now() - interval '400 days' $job$);
exception when others then
  raise notice 'pg_cron not enabled (%). Enable it in Database > Extensions to get automatic clean-up.', sqlerrm;
end $$;
