-- Lock all privileged booking RPCs to the Supabase service role.
-- Vercel calls these through the creatorx-booking-api Edge Function.
create or replace function public.verify_booking_api_token(p_token text)
returns boolean language sql stable security definer
set search_path=pg_catalog,booking_private,extensions as $$
 select booking_private.valid_api_token(p_token);
$$;
revoke all on function public.verify_booking_api_token(text) from public,anon,authenticated;
grant execute on function public.verify_booking_api_token(text) to service_role;

revoke all on function public.get_booking_availability(text,integer) from public,anon,authenticated;
grant execute on function public.get_booking_availability(text,integer) to service_role;
revoke all on function public.create_booking(text,timestamptz,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.create_booking(text,timestamptz,text,text,text,text,text,text,text,text) to service_role;
revoke all on function public.create_booking_request(text,date,time,text,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.create_booking_request(text,date,time,text,text,text,text,text,text,text,text) to service_role;
revoke all on function public.set_booking_integrations(text,uuid,text,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.set_booking_integrations(text,uuid,text,text,text,text,text,text,text) to service_role;

revoke all on function public.admin_list_bookings(text,text,text) from public,anon,authenticated;
grant execute on function public.admin_list_bookings(text,text,text) to service_role;
revoke all on function public.admin_list_booking_requests(text) from public,anon,authenticated;
grant execute on function public.admin_list_booking_requests(text) to service_role;
revoke all on function public.admin_get_availability_settings(text) from public,anon,authenticated;
grant execute on function public.admin_get_availability_settings(text) to service_role;
revoke all on function public.admin_save_availability_settings(text,jsonb) from public,anon,authenticated;
grant execute on function public.admin_save_availability_settings(text,jsonb) to service_role;
revoke all on function public.admin_block_date(text,date,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_block_date(text,date,text,boolean) to service_role;
revoke all on function public.admin_list_blocked_dates(text) from public,anon,authenticated;
grant execute on function public.admin_list_blocked_dates(text) to service_role;
revoke all on function public.admin_update_booking(text,uuid,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.admin_update_booking(text,uuid,text,timestamptz,text,text) to service_role;

revoke all on function public.claim_due_booking_notifications(text,integer) from public,anon,authenticated;
grant execute on function public.claim_due_booking_notifications(text,integer) to service_role;
revoke all on function public.finish_booking_notification(text,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.finish_booking_notification(text,uuid,boolean,text,text) to service_role;
revoke all on function public.consume_booking_rate_limit(text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.consume_booking_rate_limit(text,text,text,integer,integer) to service_role;
