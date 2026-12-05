-- CreatorX Booking Admin authenticator storage.
-- The secret is encrypted by the Next.js server before it reaches this table.
create table if not exists public.booking_admin_mfa (
  id boolean primary key default true check (id = true),
  encrypted_secret text,
  enabled boolean not null default false,
  last_used_step bigint,
  updated_at timestamptz not null default now()
);

alter table public.booking_admin_mfa enable row level security;
revoke all on table public.booking_admin_mfa from public, anon, authenticated;
grant all privileges on table public.booking_admin_mfa to service_role;

create or replace function public.booking_admin_mfa_read(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare v jsonb;
begin
  if not public.verify_booking_api_token(p_token) then raise exception 'Unauthorized'; end if;
  select jsonb_build_object(
    'encrypted_secret', encrypted_secret,
    'enabled', enabled,
    'last_used_step', last_used_step
  ) into v
  from public.booking_admin_mfa
  where id = true;
  return coalesce(v, jsonb_build_object('encrypted_secret', null, 'enabled', false, 'last_used_step', null));
end;
$function$;

create or replace function public.booking_admin_mfa_write(p_token text, p_encrypted_secret text, p_enabled boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.verify_booking_api_token(p_token) then raise exception 'Unauthorized'; end if;
  if p_encrypted_secret is null or length(p_encrypted_secret) > 2048 then raise exception 'Invalid secret'; end if;
  insert into public.booking_admin_mfa(id, encrypted_secret, enabled, last_used_step, updated_at)
  values (true, p_encrypted_secret, coalesce(p_enabled, false), null, now())
  on conflict (id) do update set
    encrypted_secret = excluded.encrypted_secret,
    enabled = excluded.enabled,
    last_used_step = null,
    updated_at = now();
  return true;
end;
$function$;

create or replace function public.booking_admin_mfa_activate(p_token text, p_step bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.verify_booking_api_token(p_token) then raise exception 'Unauthorized'; end if;
  update public.booking_admin_mfa
  set enabled = true, last_used_step = p_step, updated_at = now()
  where id = true and encrypted_secret is not null
    and (last_used_step is null or p_step > last_used_step);
  return found;
end;
$function$;

create or replace function public.booking_admin_mfa_consume(p_token text, p_step bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if not public.verify_booking_api_token(p_token) then raise exception 'Unauthorized'; end if;
  update public.booking_admin_mfa
  set last_used_step = p_step, updated_at = now()
  where id = true and enabled = true
    and (last_used_step is null or p_step > last_used_step);
  return found;
end;
$function$;

revoke all on function public.booking_admin_mfa_read(text) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_write(text, text, boolean) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_activate(text, bigint) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_consume(text, bigint) from public, anon, authenticated;
grant execute on function public.booking_admin_mfa_read(text) to service_role;
grant execute on function public.booking_admin_mfa_write(text, text, boolean) to service_role;
grant execute on function public.booking_admin_mfa_activate(text, bigint) to service_role;
grant execute on function public.booking_admin_mfa_consume(text, bigint) to service_role;
