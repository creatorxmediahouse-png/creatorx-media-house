-- CreatorX Media House: public enquiry and studio booking storage.
-- Public access is limited to inserts; only occupied date/time values are readable.
-- Personal contact details are never selectable with the publishable API key.

create table if not exists public.contact_submissions (
  id uuid primary key default gen_random_uuid(),
  reference uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text not null check (
    char_length(email) <= 254 and
    email ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'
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
    email ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'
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
grant usage on schema public to anon;

grant insert (reference, name, email, brief, services, budget, source)
  on table public.contact_submissions to anon;

grant insert (reference, booking_date, booking_time, name, email, note, client_timezone)
  on table public.studio_bookings to anon;

grant select (booking_date, booking_time)
  on table public.studio_bookings to anon;

drop policy if exists "Anyone can submit a website enquiry" on public.contact_submissions;
create policy "Anyone can submit a website enquiry"
  on public.contact_submissions
  for insert to anon
  with check (source = 'website');

drop policy if exists "Anyone can request an available studio slot" on public.studio_bookings;
create policy "Anyone can request an available studio slot"
  on public.studio_bookings
  for insert to anon
  with check (
    booking_date >= (now() at time zone 'Asia/Dubai')::date
    and booking_date <= (now() at time zone 'Asia/Dubai')::date + 90
    and char_length(btrim(name)) between 1 and 120
    and char_length(email) <= 254
    and email ~* '^[^@[:space:]]+@[^@[:space:]]+\\.[^@[:space:]]+$'
  );

drop policy if exists "Public can see reserved studio times only" on public.studio_bookings;
create policy "Public can see reserved studio times only"
  on public.studio_bookings
  for select to anon
  using (
    booking_date >= (now() at time zone 'Asia/Dubai')::date
    and booking_date <= (now() at time zone 'Asia/Dubai')::date + 90
  );
