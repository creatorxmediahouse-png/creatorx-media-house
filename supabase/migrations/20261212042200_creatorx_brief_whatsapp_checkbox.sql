-- Save WhatsApp availability for brief-linked phone bookings.
-- The existing bookings table and shared temporary-hold calendar are reused.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS whatsapp_available boolean NOT NULL DEFAULT false;

-- Replace the existing 13-argument RPC with the 14-argument form that records
-- the WhatsApp checkbox. Existing booking rows keep whatsapp_available=false.
DROP FUNCTION IF EXISTS public.submit_booking_from_hold(
  text, uuid, text, text, text, text, text, text, text, text, text, text, uuid
);

CREATE OR REPLACE FUNCTION public.submit_booking_from_hold(
  p_api_token text,
  p_hold_id uuid,
  p_owner_hash text,
  p_full_name text,
  p_email text,
  p_phone text DEFAULT NULL,
  p_company text DEFAULT NULL,
  p_purpose text DEFAULT NULL,
  p_meeting_type text DEFAULT 'zoom',
  p_idempotency_key text DEFAULT NULL,
  p_admin_email text DEFAULT NULL,
  p_call_category text DEFAULT 'discovery',
  p_brief_reference uuid DEFAULT NULL,
  p_whatsapp_available boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'booking_private'
AS $function$
DECLARE
  h public.booking_slot_holds%rowtype;
  b public.bookings%rowtype;
  s public.availability_settings%rowtype;
  brief public.contact_submissions%rowtype;
  v_now timestamptz;
  v_booking_reference uuid;
  v_booking_id uuid;
BEGIN
  IF NOT booking_private.valid_api_token(p_api_token) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '28000';
  END IF;

  IF p_hold_id IS NULL OR p_owner_hash IS NULL OR p_owner_hash !~ '^[0-9a-f]{64}$'
     OR p_meeting_type NOT IN ('phone','zoom')
     OR p_call_category NOT IN ('discovery','brief_discussion')
     OR (p_call_category = 'discovery' AND (p_brief_reference IS NOT NULL OR p_meeting_type <> 'zoom'))
     OR (p_call_category = 'brief_discussion' AND (p_brief_reference IS NULL OR p_meeting_type <> 'phone')) THEN
    RAISE EXCEPTION 'Invalid reservation details';
  END IF;

  IF p_full_name IS NULL OR char_length(btrim(p_full_name)) NOT BETWEEN 1 AND 120
     OR p_email IS NULL OR char_length(p_email) > 254
     OR p_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     OR (p_phone IS NOT NULL AND length(p_phone) > 40)
     OR (p_meeting_type = 'phone' AND nullif(btrim(p_phone),'') IS NULL)
     OR (p_company IS NOT NULL AND length(p_company) > 160)
     OR (p_purpose IS NOT NULL AND length(p_purpose) > 2000) THEN
    RAISE EXCEPTION 'Invalid booking details';
  END IF;

  IF p_call_category = 'brief_discussion' THEN
    SELECT * INTO brief
      FROM public.contact_submissions
      WHERE reference = p_brief_reference
        AND lower(email) = lower(btrim(p_email));
    IF brief.id IS NULL THEN
      RAISE EXCEPTION 'The original project brief could not be verified';
    END IF;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('creatorx_discovery_bookings', 0));
  v_now := clock_timestamp();
  SELECT * INTO h
    FROM public.booking_slot_holds
    WHERE id = p_hold_id AND owner_hash = p_owner_hash
    FOR UPDATE;
  IF h.id IS NULL THEN
    RAISE EXCEPTION 'Your reservation could not be found. Choose a time again';
  END IF;

  IF h.status = 'converted' THEN
    SELECT * INTO b FROM public.bookings WHERE id = h.booking_id;
    IF b.id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'existing', true, 'id', b.id, 'reference', b.reference,
        'status', b.status, 'start_at', b.start_at, 'end_at', b.end_at,
        'call_category', b.call_category, 'brief_reference', b.brief_reference,
        'whatsapp_available', b.whatsapp_available);
    END IF;
  END IF;
  IF h.status <> 'active' OR h.expires_at <= v_now THEN
    IF h.status = 'active' THEN
      UPDATE public.booking_slot_holds SET status = 'expired', updated_at = v_now WHERE id = h.id;
    END IF;
    RAISE EXCEPTION 'Your 15-minute reservation has expired. Please choose another time';
  END IF;

  SELECT * INTO s FROM public.availability_settings WHERE id = 1;
  IF EXISTS (
    SELECT 1 FROM public.bookings x
    WHERE x.status IN ('pending','confirmed')
      AND x.start_at < h.end_at + make_interval(mins => s.buffer_minutes)
      AND x.end_at + make_interval(mins => s.buffer_minutes) > h.start_at
  ) THEN
    RAISE EXCEPTION 'This time has just been taken. Please choose another slot' USING ERRCODE = '23P01';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.booking_slot_holds x
    WHERE x.id <> h.id AND x.status = 'active' AND x.expires_at > v_now
      AND x.start_at < h.end_at + make_interval(mins => s.buffer_minutes)
      AND x.end_at + make_interval(mins => s.buffer_minutes) > h.start_at
  ) THEN
    RAISE EXCEPTION 'This time has just been taken. Please choose another slot' USING ERRCODE = '23P01';
  END IF;

  INSERT INTO public.bookings(
    start_at,end_at,status,full_name,email,phone,company,purpose,timezone,idempotency_key,
    zoom_status,calendar_status,call_category,brief_reference,whatsapp_available
  ) VALUES (
    h.start_at,h.end_at,'pending',btrim(p_full_name),lower(btrim(p_email)),
    nullif(btrim(p_phone),''),nullif(btrim(p_company),''),
    nullif(btrim(p_purpose),''),h.timezone,
    coalesce(p_idempotency_key,'booking-hold:' || h.id::text),
    CASE WHEN p_meeting_type = 'phone' THEN 'not_required' ELSE 'pending' END,
    'pending',p_call_category,p_brief_reference,
    CASE WHEN p_call_category = 'brief_discussion' THEN coalesce(p_whatsapp_available, false) ELSE false END
  ) RETURNING id,reference INTO v_booking_id,v_booking_reference;

  UPDATE public.booking_slot_holds
    SET status = 'converted', booking_id = v_booking_id, updated_at = v_now
    WHERE id = h.id;

  INSERT INTO public.booking_notifications(booking_id,notification_type,recipient,scheduled_at,idempotency_key)
  VALUES
    (v_booking_id,'pending_confirmation',lower(btrim(p_email)),v_now,'pending-confirmation-' || v_booking_reference::text),
    (v_booking_id,'admin_new_booking',lower(coalesce(nullif(trim(p_admin_email),''),'creatorxmediahouse@gmail.com')),v_now,'admin-new-' || v_booking_reference::text)
  ON CONFLICT(idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'ok',true,'existing',false,'id',v_booking_id,'reference',v_booking_reference,
    'status','pending','start_at',h.start_at,'end_at',h.end_at,'server_now',v_now,
    'call_category',p_call_category,'brief_reference',p_brief_reference,
    'whatsapp_available',CASE WHEN p_call_category = 'brief_discussion' THEN coalesce(p_whatsapp_available, false) ELSE false END
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_booking_from_hold(
  text, uuid, text, text, text, text, text, text, text, text, text, text, uuid, boolean
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_booking_from_hold(
  text, uuid, text, text, text, text, text, text, text, text, text, text, uuid, boolean
) TO service_role;

COMMENT ON COLUMN public.bookings.whatsapp_available IS
  'Whether the client says WhatsApp is available on the submitted phone number for a brief discussion call.';
