create table if not exists public.ask_submissions (
  id uuid primary key default gen_random_uuid(),
  reference uuid not null unique default gen_random_uuid(),
  email text not null,
  message text not null,
  source text not null default 'FAQ — Ask us',
  status text not null default 'new' check (status in ('new', 'read', 'replied', 'archived')),
  email_status text not null default 'pending' check (email_status in ('pending', 'sent', 'failed', 'not_configured')),
  created_at timestamptz not null default now(),
  constraint ask_submissions_email_length check (char_length(email) between 3 and 254),
  constraint ask_submissions_message_length check (char_length(message) between 1 and 5000)
);
create index if not exists ask_submissions_created_at_idx on public.ask_submissions (created_at desc);
alter table public.ask_submissions enable row level security;
revoke all on table public.ask_submissions from public, anon, authenticated;
grant all on table public.ask_submissions to service_role;

create or replace function public.create_ask_submission(p_api_token text,p_email text,p_message text,p_source text default 'FAQ — Ask us')
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, booking_private
as $function$
declare v_row public.ask_submissions;
begin
  if not booking_private.valid_api_token(p_api_token) then raise exception 'Unauthorized' using errcode = '28000'; end if;
  if p_email is null or length(trim(p_email)) < 3 or length(trim(p_email)) > 254 or p_message is null or length(trim(p_message)) < 1 or length(trim(p_message)) > 5000 then
    raise exception 'Invalid question details' using errcode = '22023';
  end if;
  insert into public.ask_submissions (email,message,source)
  values (lower(trim(p_email)),trim(p_message),case when p_source is null or length(trim(p_source))=0 then 'FAQ — Ask us' else left(trim(p_source),80) end)
  returning * into v_row;
  return jsonb_build_object('id',v_row.id,'reference',v_row.reference,'created_at',v_row.created_at);
end;
$function$;

create or replace function public.admin_list_ask_submissions(p_api_token text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public, booking_private
as $function$
begin
  if not booking_private.valid_api_token(p_api_token) then raise exception 'Unauthorized' using errcode = '28000'; end if;
  return jsonb_build_object(
    'items',coalesce((select jsonb_agg(to_jsonb(recent) order by recent.created_at desc) from (
      select id,reference,email,message,source,status,email_status,created_at from public.ask_submissions order by created_at desc limit 100
    ) as recent),'[]'::jsonb),
    'total',(select count(*) from public.ask_submissions)
  );
end;
$function$;

create or replace function public.update_ask_submission_email_status(p_api_token text,p_reference uuid,p_email_status text)
returns boolean language plpgsql security definer set search_path = pg_catalog, public, booking_private
as $function$
begin
  if not booking_private.valid_api_token(p_api_token) then raise exception 'Unauthorized' using errcode = '28000'; end if;
  if p_email_status not in ('sent','failed','not_configured') then raise exception 'Invalid email notification status' using errcode = '22023'; end if;
  update public.ask_submissions set email_status=p_email_status where reference=p_reference;
  return found;
end;
$function$;

revoke all on function public.create_ask_submission(text,text,text,text) from public,anon,authenticated;
revoke all on function public.admin_list_ask_submissions(text) from public,anon,authenticated;
revoke all on function public.update_ask_submission_email_status(text,uuid,text) from public,anon,authenticated;
grant execute on function public.create_ask_submission(text,text,text,text) to service_role;
grant execute on function public.admin_list_ask_submissions(text) to service_role;
grant execute on function public.update_ask_submission_email_status(text,uuid,text) to service_role;