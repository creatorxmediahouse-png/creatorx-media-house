-- Restrict authenticator RPCs to the server-side service role.
-- These SECURITY DEFINER functions validate the private API token as defense in depth.
revoke all on function public.booking_admin_mfa_read(text) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_write(text, text, boolean) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_activate(text, bigint) from public, anon, authenticated;
revoke all on function public.booking_admin_mfa_consume(text, bigint) from public, anon, authenticated;
grant execute on function public.booking_admin_mfa_read(text) to service_role;
grant execute on function public.booking_admin_mfa_write(text, text, boolean) to service_role;
grant execute on function public.booking_admin_mfa_activate(text, bigint) to service_role;
grant execute on function public.booking_admin_mfa_consume(text, bigint) to service_role;
