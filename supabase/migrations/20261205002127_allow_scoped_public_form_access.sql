-- Allow the website's anonymous server-side API routes to submit forms
-- using the Supabase publishable key. Personal data remains non-readable.
-- The only public read capability is the occupied booking date/time list.

revoke all on table public.contact_submissions from public, anon, authenticated;
revoke all on table public.studio_bookings from public, anon, authenticated;

grant usage on schema public to anon;

grant insert (reference, name, email, brief, services, budget, source)
  on table public.contact_submissions to anon;

grant insert (reference, booking_date, booking_time, name, email, note, client_timezone)
  on table public.studio_bookings to anon;

grant select (booking_date, booking_time)
  on table public.studio_bookings to anon;

drop policy if exists "Deny direct public access" on public.contact_submissions;
drop policy if exists "Anyone can submit a website enquiry" on public.contact_submissions;
create policy "Anyone can submit a website enquiry"
  on public.contact_submissions
  for insert to anon
  with check (
    source = 'website'
    and char_length(btrim(name)) between 1 and 120
    and char_length(email) <= 254
    and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and (brief is null or char_length(brief) <= 8000)
    and cardinality(services) <= 20
    and (budget is null or char_length(budget) <= 80)
  );

drop policy if exists "Deny direct public access" on public.studio_bookings;
drop policy if exists "Anyone can request an available studio slot" on public.studio_bookings;
create policy "Anyone can request an available studio slot"
  on public.studio_bookings
  for insert to anon
  with check (
    booking_date >= (now() at time zone 'Asia/Dubai')::date
    and booking_date <= (now() at time zone 'Asia/Dubai')::date + 90
    and char_length(btrim(name)) between 1 and 120
    and char_length(email) <= 254
    and email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
    and (note is null or char_length(note) <= 3000)
    and (client_timezone is null or char_length(client_timezone) <= 100)
  );

drop policy if exists "Public can see reserved studio times only" on public.studio_bookings;
create policy "Public can see reserved studio times only"
  on public.studio_bookings
  for select to anon
  using (
    booking_date >= (now() at time zone 'Asia/Dubai')::date
    and booking_date <= (now() at time zone 'Asia/Dubai')::date + 90
  );

alter table public.contact_submissions enable row level security;
alter table public.studio_bookings enable row level security;
