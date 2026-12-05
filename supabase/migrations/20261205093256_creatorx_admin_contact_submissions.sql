-- Allow the authenticated admin booking API to read recent project briefs.
-- Public browser roles retain no direct SELECT or RPC access to contact submissions.

create or replace function public.admin_list_contact_submissions(p_api_token text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, booking_private
as $function$
begin
  if not booking_private.valid_api_token(p_api_token) then
    raise exception 'Unauthorized' using errcode = '28000';
  end if;

  return jsonb_build_object(
    'items',
    coalesce(
      (
        select jsonb_agg(to_jsonb(recent) order by recent.created_at desc)
        from (
          select id, reference, name, email, brief, services, budget, source, created_at
          from public.contact_submissions
          order by created_at desc
          limit 100
        ) as recent
      ),
      '[]'::jsonb
    ),
    'total',
    (select count(*) from public.contact_submissions)
  );
end;
$function$;

revoke all on function public.admin_list_contact_submissions(text) from public, anon, authenticated;
grant execute on function public.admin_list_contact_submissions(text) to service_role;
