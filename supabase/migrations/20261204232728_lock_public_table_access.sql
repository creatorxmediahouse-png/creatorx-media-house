-- Harden contact and booking tables for server-only access.
-- This migration is intentionally safe before the base tables exist.

do $$
begin
  if to_regclass('public.contact_submissions') is not null then
    execute 'drop policy if exists "Anyone can submit a website enquiry" on public.contact_submissions';
    execute 'drop policy if exists "Deny direct public access" on public.contact_submissions';
    execute 'revoke all on table public.contact_submissions from public, anon, authenticated';
    execute 'grant all privileges on table public.contact_submissions to service_role';
    execute 'alter table public.contact_submissions enable row level security';
    execute 'create policy "Deny direct public access" on public.contact_submissions for all to anon, authenticated using (false) with check (false)';
  end if;

  if to_regclass('public.studio_bookings') is not null then
    execute 'drop policy if exists "Anyone can request an available studio slot" on public.studio_bookings';
    execute 'drop policy if exists "Public can see reserved studio times only" on public.studio_bookings';
    execute 'drop policy if exists "Deny direct public access" on public.studio_bookings';
    execute 'revoke all on table public.studio_bookings from public, anon, authenticated';
    execute 'grant all privileges on table public.studio_bookings to service_role';
    execute 'alter table public.studio_bookings enable row level security';
    execute 'create policy "Deny direct public access" on public.studio_bookings for all to anon, authenticated using (false) with check (false)';
  end if;
end
$$;
