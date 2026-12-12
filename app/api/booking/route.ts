import { failure, validEmail } from '../../../lib/studio';
import {
  bookingRpc, bookingVisitorOwnerHash, checkBookingRateLimit, errorMessage, validTimezone,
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
  const whatsappAvailable = callCategory === 'brief_discussion' && data.whatsappAvailable === true;
  const bookingPurpose = ('[Meeting type: ' + meetingType + ']\n' + note).slice(0, 2000);
  const holdId = typeof data.holdId === 'string' ? data.holdId : '';
  const timezone = typeof data.timeZone === 'string' ? data.timeZone : 'Asia/Kolkata';
  if (!validTimezone(timezone)) return failure('Choose a valid timezone.', 400);
  const idempotencyKey = (req.headers.get('Idempotency-Key') || data.idempotencyKey || crypto.randomUUID()).slice(0, 120);

  if (
    !name || name.length > 120 || !validEmail(email) || phone.length > 40
    || (meetingType === 'phone' && !phone) || company.length > 160 || note.length > 1900
    || !UUID.test(holdId)
    || (callCategory === 'brief_discussion' && (
      meetingType !== 'phone' || !briefReference || !UUID.test(briefReference)
    ))
    || (callCategory === 'discovery' && (
      meetingType !== 'zoom' || briefReference !== null
    ))
  ) return failure('Please check your details and choose a reserved time.', 400);

  try {
    if (!await checkBookingRateLimit(req, 'public-booking-submit', 8, 3600)) {
      return failure('Too many booking attempts. Please try again later.', 429);
    }

    let ownerHash = '';
    try { ownerHash = bookingVisitorOwnerHash(data.visitorToken); }
    catch { return failure('Your booking session has expired. Please choose a time again.', 400); }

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
      p_whatsapp_available: whatsappAvailable,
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
      whatsappAvailable,
      status: 'pending',
      notificationProviderConfigured: emailQueue.configured,
      message: 'Your call request has been submitted. The selected time remains reserved while CreatorX reviews it.',
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    return failure(errorMessage(error), status === 409 ? 409 : status && status >= 400 && status < 500 ? status : 503);
  }
}
