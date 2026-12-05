create or replace function public.admin_update_booking(
 p_api_token text,p_reference uuid,p_action text,p_start_at timestamptz default null,
 p_timezone text default 'Asia/Kolkata',p_admin_email text default null
)
returns jsonb language plpgsql security definer
set search_path=pg_catalog,public,booking_private
as $$
declare b public.bookings%rowtype;s public.availability_settings%rowtype;local_start timestamp;new_end timestamptz;n integer;slot_time time;
begin
 if not booking_private.valid_api_token(p_api_token) then raise exception 'Unauthorized' using errcode='28000'; end if;
 perform pg_advisory_xact_lock(hashtextextended('creatorx_discovery_bookings',0));
 select * into b from public.bookings where reference=p_reference for update;
 if b.id is null then raise exception 'Booking not found'; end if;
 if b.status<>'confirmed' then raise exception 'Only confirmed bookings can be changed'; end if;
 if p_action='cancel' then
  update public.bookings set status='cancelled',
   zoom_status=case when zoom_meeting_id is null then 'not_configured' else 'cancelled' end,
   calendar_status=case when calendar_event_id is null then 'not_configured' else 'cancelled' end,updated_at=now()
  where id=b.id returning * into b;
  insert into public.booking_notifications(booking_id,notification_type,recipient,idempotency_key)
  values(b.id,'cancelled',b.email,'cancelled-'||b.reference::text||'-'||extract(epoch from now())::bigint);
 elsif p_action='reschedule' then
  if p_start_at is null then raise exception 'Choose a new date and time'; end if;
  select * into s from public.availability_settings where id=1 for share;
  begin local_start:=p_start_at at time zone s.timezone;
  exception when others then raise exception 'Invalid working timezone'; end;
  slot_time:=local_start::time;new_end:=p_start_at+make_interval(mins=>s.meeting_duration_minutes);
  if not(extract(isodow from local_start)::smallint=any(s.working_days)) then raise exception 'That day is not bookable'; end if;
  if slot_time<s.start_time or slot_time+make_interval(mins=>s.meeting_duration_minutes)>s.end_time then raise exception 'Time outside working hours'; end if;
  if mod((extract(hour from slot_time)::integer*60+extract(minute from slot_time)::integer)-(extract(hour from s.start_time)::integer*60+extract(minute from s.start_time)::integer),s.slot_interval_minutes)<>0 then raise exception 'Invalid slot interval'; end if;
  if p_start_at<now()+make_interval(mins=>s.min_advance_minutes) or p_start_at>now()+make_interval(days=>s.max_advance_days) then raise exception 'Outside booking window'; end if;
  if exists(select 1 from public.blocked_dates where blocked_date=local_start::date) then raise exception 'That date is blocked'; end if;
  select count(*) into n from public.bookings x where x.id<>b.id and x.status='confirmed' and (x.start_at at time zone s.timezone)::date=local_start::date;
  if n>=s.daily_limit then raise exception 'Daily booking limit reached'; end if;
  if exists(select 1 from public.bookings x where x.id<>b.id and x.status='confirmed' and x.start_at<new_end+make_interval(mins=>s.buffer_minutes) and x.end_at+make_interval(mins=>s.buffer_minutes)>p_start_at) then raise exception 'This time has already been booked' using errcode='23P01'; end if;
  update public.bookings set start_at=p_start_at,end_at=new_end,timezone=s.timezone,
   zoom_status=case when zoom_meeting_id is null then 'not_configured' else 'pending' end,
   calendar_status=case when calendar_event_id is null then 'not_configured' else 'pending' end,updated_at=now()
  where id=b.id returning * into b;
  delete from public.booking_notifications where booking_id=b.id and notification_type in ('reminder_24h','reminder_1h') and status='pending';
  insert into public.booking_notifications(booking_id,notification_type,recipient,scheduled_at,idempotency_key) values
   (b.id,'reminder_24h',b.email,greatest(now(),p_start_at-interval '24 hours'),'reminder-24h-'||b.reference::text||'-'||extract(epoch from now())::bigint),
   (b.id,'reminder_1h',b.email,greatest(now(),p_start_at-interval '1 hour'),'reminder-1h-'||b.reference::text||'-'||extract(epoch from now())::bigint),
   (b.id,'rescheduled',b.email,now(),'rescheduled-'||b.reference::text||'-'||extract(epoch from now())::bigint);
 else raise exception 'Unsupported action'; end if;
 if p_admin_email is not null and length(trim(p_admin_email))>0 then
  insert into public.booking_notifications(booking_id,notification_type,recipient,idempotency_key)
  values(b.id,case when p_action='cancel' then 'cancelled' else 'rescheduled' end,lower(trim(p_admin_email)),'admin-'||p_action||'-'||b.reference::text||'-'||extract(epoch from now())::bigint);
 end if;
 return to_jsonb(b)-'zoom_start_url';
end;
$$;
revoke all on function public.admin_update_booking(text,uuid,text,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.admin_update_booking(text,uuid,text,timestamptz,text,text) to service_role;
