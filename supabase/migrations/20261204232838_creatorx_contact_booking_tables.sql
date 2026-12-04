-- CreatorX Media House: private contact enquiry and studio booking storage.
-- Only trusted server-side API routes may read or write these records.

create table if not exists public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  reference uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (
    char_length(email) <= 254 and
    email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  brief text,
  services text[] not null default '{}',
  budget text,
  source text not null default 'website' check (source = 'website'),
  created_at timestamptz not null default now(),
  constraint contact_brief_size check (brief is null or char_length(brief) <= 8000),
  constraint contact_services_size check (cardinality(services) <= 20),
  constraint contact_budget_size check (budget is null or char_length(budget) <= 80)
);

create table if not exists public.studio_bookings (
  id uuid primary key default gen_random_uuid(),
  reference uuid not null unique default gen_random_uuid(),
  booking_date date not null,
  booking_time time without time zone not null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (
    char_length(email) <= 254 and
    email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  note text,
  client_timezone text,
  created_at timestamptz not null default now(),
  constraint booking_note_size check (note is null or char_length(note) <= 3000),
  constraint booking_timezone_size check (client_timezone is null or char_length(client_timezone) <= 100),
  constraint studio_bookings_unique_slot unique (booking_date, booking_time)
);

alter table public.contact_submissions enable row level security;
alter table public.studio_bookings enable row level security;

revoke all on table public.contact_submissions from public, anon, authenticated;
revoke all on table public.studio_bookings from public, anon, authenticated;
grant all privileges on table public.contact_submissions to service_role;
grant all privileges on table public.studio_bookings to service_role;

drop policy if exists "Deny direct public access" on public.contact_submissions;
create policy "Deny direct public access"
  on public.contact_submissions for all
  to anon, authenticated
  using (false)
  with check (false);

drop policy if exists "Deny direct public access" on public.studio_bookings;
create policy "Deny direct public access"
  on public.studio_bookings for all
  to anon, authenticated
  using (false)
  with check (false);
