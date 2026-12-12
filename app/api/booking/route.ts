import { failure, validEmail } from '../../../lib/studio';
import {
  bookingRpc, bookingVisitorOwnerHash, checkBookingRateLimit, errorMessage, localTimeToIso, validTimezone,
} from '../../../lib/booking-server';
import { getGoogleBusy } from '../../../lib/booking-integrations';
import { processBookingNotifications } from '../../../lib/booking-notifications';

export const runtime = 'nodejs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 8000) {
    return failure('Please check your meeting details.', 400);
  }
  if (data.website) return failure('Request could not be accepted.', 400);

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const company = typeof data.company === 'string' ? data.company.trim() : '';
  const note = typeof data.purpose === 'string' ? data.purpose.trim() : (typeof data.note === 'string' ? data.note.trim() : '');
  const meetingType: 'phone' | 'zoom' = data.meetingType === 'phone' ? 'phone' : 'zoom';
  const callCategory = data.callCategory === 'brief_discussion' ? 'brief_discussion' : 'discovery';
  const briefReference = typeof data.briefReference === 'string' ? data.briefReference : null;
  const bookingPurpose = ('[Meeting type: ' + meetingType + ']\\n' + note).slice(0, 2000);
  let holdId = typeof data.holdId === 'string' ? data.holdId : '';
  const timezone = typeof data.timeZone === 'string' ? data.timeZone : 'Asia/Kolkata';
  if (!validTimezone(timezone)) return failure('Choose a valid timezone.', 400);

  let legacyStartAt = '';
  if (!holdId) {
    if (typeof data.startAt === 'string' && Number.isFinite(Date.parse(data.startAt))) {
      legacyStartAt = new Date(data.startAt).toISOString();
    } else if (typeof data.date === 'string' && typeof data.time === 'string') {
      try { legacyStartAt = localTimeToIso(data.date, data.time, timezone); }
      catch { return failure('Choose a valid date and time.', 400); }
    }
  }
  const idempotencyKey = (req.headers.get('Idempotency-Key') || data.idempotencyKey || crypto.randomUUID()).slice(0, 120);

  if (
    !name || name.length > 120 || !validEmail(email) || phone.length > 40
    || (meetingType === 'phone' && !phone) || company.length > 160 || note.length > 1900
    || (!holdId && (!legacyStartAt || Date.parse(legacyStartAt) <= Date.now()))
    || (holdId && !UUID.test(holdId))
    || (callCategory === 'brief_discussion' && (!briefReference || !UUID.test(briefReference)))
    || (callCategory === 'discovery' && briefReference !== null)
  ) return failure('Please check your details and choose a reserved time.', 400);

  try {
    if (!await checkBookingRateLimit(req, 'public-booking-submit', 8, 3600)) {
      return failure('Too many booking attempts. Please try again later.', 429);
    }

    let ownerHash = '';
    if (holdId) {
      try { ownerHash = bookingVisitorOwnerHash(data.visitorToken); }
      catch { return failure('Your booking session has expired. Please choose a time again.', 400); }
    } else {
      // Backward compatibility for cached pages from before the 15-minute hold UI
      // was deployed. They still receive a real shared hold which is immediately
      // converted into a pending request, never an unreserved confirmed booking.
      try {
        ownerHash = bookingVisitorOwnerHash(crypto.randomUUID());
        const legacyHold = await bookingRpc<Record<string, unknown>>('create_booking_hold', {
          p_start_at: legacyStartAt,
          p_timezone: timezone,
          p_owner_hash: ownerHash,
        });
        holdId = String(legacyHold.hold_id || '');
        if (!UUID.test(holdId)) return failure('That time could not be reserved. Please choose another slot.', 409);
      } catch (error) {
        const status = (error as Error & { status?: number }).status;
        return failure(errorMessage(error), status === 409 ? 409 : status && status >= 400 && status < 500 ? status : 503);
      }
    }

    const hold = await bookingRpc<Record<string, unknown>>('get_booking_hold', { p_owner_hash: ownerHash });
    if (!hold || hold.hold_id !== holdId) {
      return failure('Your 15-minute reservation could not be found. Please choose a time again.', 409);
    }
    if (hold.status === 'active') {
      if (hold.expires_at && Date.parse(String(hold.expires_at)) <= Date.now()) {
        return failure('Your 15-minute reservation has expired. Please choose another time.', 409);
      }
      const busy = await getGoogleBusy(String(hold.start_at), String(hold.end_at));
      if (busy.some(interval => Date.parse(interval.start) < Date.parse(String(hold.end_at)) && Date.parse(interval.end) > Date.parse(String(hold.start_at)))) {
        await bookingRpc('release_booking_hold', { p_owner_hash: ownerHash, p_hold_id: holdId }).catch(() => null);
        return failure('That time is now busy in the connected calendar. Please choose another slot.', 409);
      }
    } else if (hold.status !== 'converted') {
      return failure('Your 15-minute reservation has expired. Please choose another time.', 409);
    }

    const booking = await bookingRpc<Record<string, unknown>>('submit_booking_from_hold', {
      p_hold_id: holdId,
      p_owner_hash: ownerHash,
      p_full_name: name,
      p_email: email,
      p_phone: phone || null,
      p_company: company || null,
      p_purpose: bookingPurpose,
      p_meeting_type: meetingType,
      p_idempotency_key: idempotencyKey,
      p_admin_email: process.env.CONTACT_NOTIFICATION_EMAIL || null,
      p_call_category: callCategory,
      p_brief_reference: briefReference,
    });

    const reference = String(booking.reference || '');
    if (!reference) return failure('The booking could not be verified. Please contact the studio.', 503);
    const emailQueue = await processBookingNotifications(8).catch(() => ({ configured: false, processed: 0, sent: 0, failed: 0 }));

    return Response.json({
      ok: true,
      ref: reference,
      startAt: booking.start_at,
      endAt: booking.end_at,
      durationMinutes: Math.round((Date.parse(String(booking.end_at)) - Date.parse(String(booking.start_at))) / 60000),
      meetingType,
      callCategory,
      briefReference,
      status: 'pending',
      notificationProviderConfigured: emailQueue.configured,
      message: 'Your call request has been submitted. The selected time remains reserved while CreatorX reviews it.',
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    return failure(errorMessage(error), status === 409 ? 409 : status && status >= 400 && status < 500 ? status : 503);
  }
}
