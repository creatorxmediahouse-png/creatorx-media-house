-- Two call categories share the existing booking calendar and temporary-hold system.
-- Existing bookings retain their original IDs and default to discovery calls.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS call_category text NOT NULL DEFAULT 'discovery',
  ADD COLUMN IF NOT EXISTS brief_reference uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_call_category_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_call_category_check
      CHECK (call_category IN ('discovery', 'brief_discussion'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_brief_reference_fkey'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_brief_reference_fkey
      FOREIGN KEY (brief_reference)
      REFERENCES public.contact_submissions(reference)
      ON DELETE RESTRICT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND conname = 'bookings_brief_category_reference_check'
  ) THEN
    ALTER TABLE public.bookings
      ADD CONSTRAINT bookings_brief_category_reference_check
      CHECK (
        (call_category = 'discovery' AND brief_reference IS NULL)
        OR
        (call_category = 'brief_discussion' AND brief_reference IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS bookings_call_category_start_at_idx
  ON public.bookings (call_category, start_at DESC);

CREATE INDEX IF NOT EXISTS bookings_brief_reference_idx
  ON public.bookings (brief_reference)
  WHERE brief_reference IS NOT NULL;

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
  p_brief_reference uuid DEFAULT NULL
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
  v_now timestamptz;
  v_booking_reference uuid;
  v_booking_id uuid;
BEGIN
  IF NOT booking_private.valid_api_token(p_api_token) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '28000';
  END IF;

  IF p_hold_id IS NULL OR p_owner_hash IS NULL OR p_owner_hash !~ '^[0-9a-f]{64}$'
     OR p_meeting_type NOT IN ('phone', 'zoom')
     OR p_call_category NOT IN ('discovery', 'brief_discussion') THEN
    RAISE EXCEPTION 'Invalid reservation';
  END IF;

  IF (p_call_category = 'brief_discussion' AND p_brief_reference IS NULL)
     OR (p_call_category = 'discovery' AND p_brief_reference IS NOT NULL) THEN
    RAISE EXCEPTION 'Choose a valid project brief for this call';
  END IF;

  IF p_call_category = 'brief_discussion' AND NOT EXISTS (
    SELECT 1
    FROM public.contact_submissions cs
    WHERE cs.reference = p_brief_reference
      AND lower(cs.email) = lower(btrim(p_email))
  ) THEN
    RAISE EXCEPTION 'The submitted brief could not be matched to this email address';
  END IF;

  IF p_full_name IS NULL OR char_length(btrim(p_full_name)) NOT BETWEEN 1 AND 120
     OR p_email IS NULL OR char_length(p_email) > 254
     OR p_email !~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
     OR (p_phone IS NOT NULL AND length(p_phone) > 40)
     OR (p_meeting_type = 'phone' AND nullif(btrim(p_phone), '') IS NULL)
     OR (p_company IS NOT NULL AND length(p_company) > 160)
     OR (p_purpose IS NOT NULL AND length(p_purpose) > 2000) THEN
    RAISE EXCEPTION 'Invalid booking details';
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
      RETURN jsonb_build_object(
        'ok', true, 'existing', true, 'id', b.id, 'reference', b.reference,
        'status', b.status, 'start_at', b.start_at, 'end_at', b.end_at,
        'call_category', b.call_category, 'brief_reference', b.brief_reference
      );
    END IF;
  END IF;

  IF h.status <> 'active' OR h.expires_at <= v_now THEN
    IF h.status = 'active' THEN
      UPDATE public.booking_slot_holds
      SET status = 'expired', updated_at = v_now
      WHERE id = h.id;
    END IF;
    RAISE EXCEPTION 'Your 15-minute reservation has expired. Please choose another time';
  END IF;

  SELECT * INTO s FROM public.availability_settings WHERE id = 1;

  IF EXISTS (
    SELECT 1 FROM public.bookings x
    WHERE x.status IN ('pending', 'confirmed')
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

  INSERT INTO public.bookings (
    start_at, end_at, status, full_name, email, phone, company, purpose, timezone,
    idempotency_key, zoom_status, calendar_status, call_category, brief_reference
  ) VALUES (
    h.start_at, h.end_at, 'pending', btrim(p_full_name), lower(btrim(p_email)),
    nullif(btrim(p_phone), ''), nullif(btrim(p_company), ''),
    nullif(btrim(p_purpose), ''), h.timezone,
    coalesce(p_idempotency_key, 'booking-hold:' || h.id::text),
    CASE WHEN p_meeting_type = 'phone' THEN 'not_required' ELSE 'pending' END,
    'pending', p_call_category, p_brief_reference
  ) RETURNING id, reference INTO v_booking_id, v_booking_reference;

  UPDATE public.booking_slot_holds
  SET status = 'converted', booking_id = v_booking_id, updated_at = v_now
  WHERE id = h.id;

  INSERT INTO public.booking_notifications (
    booking_id, notification_type, recipient, scheduled_at, idempotency_key
  ) VALUES
    (v_booking_id, 'pending_confirmation', lower(btrim(p_email)), v_now,
      'pending-confirmation-' || v_booking_reference::text),
    (v_booking_id, 'admin_new_booking',
      lower(coalesce(nullif(trim(p_admin_email), ''), 'creatorxmediahouse@gmail.com')),
      v_now, 'admin-new-' || v_booking_reference::text)
  ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true, 'existing', false, 'id', v_booking_id, 'reference', v_booking_reference,
    'status', 'pending', 'start_at', h.start_at, 'end_at', h.end_at,
    'server_now', v_now, 'call_category', p_call_category, 'brief_reference', p_brief_reference
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.submit_booking_from_hold(
  text, uuid, text, text, text, text, text, text, text, text, text, text, uuid
) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.submit_booking_from_hold(
  text, uuid, text, text, text, text, text, text, text, text, text, text, uuid
) TO service_role;

COMMENT ON COLUMN public.bookings.call_category IS
  'discovery for prospective agency clients; brief_discussion for calls linked to an existing contact submission.';
COMMENT ON COLUMN public.bookings.brief_reference IS
  'Reference of the original contact_submissions record for a brief discussion call.';
