import { failure, validEmail } from '../../../lib/studio';
import { bookingRpc, checkBookingRateLimit, errorMessage, localTimeToIso, validTimezone } from '../../../lib/booking-server';
import { createGoogleEvent, getGoogleBusy, createZoomMeeting } from '../../../lib/booking-integrations';
import { processBookingNotifications } from '../../../lib/booking-notifications';

export const runtime = 'nodejs';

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
  const purpose = typeof data.purpose === 'string' ? data.purpose.trim() : '';
  const note = typeof data.note === 'string' ? data.note.trim() : '';
  const meetingType: 'phone' | 'zoom' = data.meetingType === 'phone' ? 'phone' : 'zoom';
  const bookingPurpose = ('[Meeting type: ' + meetingType + ']\n' + (purpose || note)).slice(0, 2000);
  const timezone = typeof data.timeZone === 'string' ? data.timeZone : 'Asia/Kolkata';
  let startAt = typeof data.startAt === 'string' ? data.startAt : '';

  if (!startAt && typeof data.date === 'string' && typeof data.time === 'string') {
    try { startAt = localTimeToIso(data.date, data.time, validTimezone(timezone) ? timezone : 'Asia/Kolkata'); }
    catch { return failure('Choose a valid date and time.', 400); }
  }

  if (
    !name || name.length > 120 || !validEmail(email) || phone.length > 40
    || (meetingType === 'phone' && !phone) || company.length > 160 || purpose.length > 2000 || note.length > 2000
    || !validTimezone(timezone) || !startAt || !Number.isFinite(Date.parse(startAt))
  ) return failure('Please check your details and choose a valid available time.', 400);

  try {
    if (!await checkBookingRateLimit(req, 'public-booking', 8, 3600)) return failure('Too many booking attempts. Please try again later.', 429);
    const start = new Date(startAt);
    if (start.getTime() <= Date.now()) return failure('Choose a future meeting time.', 400);

    const currentSettings = await bookingRpc<Record<string, unknown>>('admin_get_availability_settings');
    const meetingMinutes = Math.max(5, Number(currentSettings.meeting_duration_minutes || 30));
    const calendarEnd = new Date(start.getTime() + meetingMinutes * 60_000).toISOString();
    const busy = await getGoogleBusy(start.toISOString(), calendarEnd);
    if (busy.some(interval => Date.parse(interval.start) < Date.parse(calendarEnd) && Date.parse(interval.end) > start.getTime())) {
      return failure('That time conflicts with the connected calendar. Please choose another slot.', 409);
    }

    const idempotencyKey = (req.headers.get('Idempotency-Key') || data.idempotencyKey || crypto.randomUUID()).slice(0, 120);
    const booking = await bookingRpc<Record<string, unknown>>('create_booking', {
      p_start_at: start.toISOString(), p_timezone: timezone, p_full_name: name, p_email: email,
      p_phone: phone || null, p_company: company || null, p_purpose: bookingPurpose,
      p_idempotency_key: idempotencyKey, p_admin_email: process.env.CONTACT_NOTIFICATION_EMAIL || null,
    });

    const reference = String(booking.reference || '');
    if (booking.existing === true) {
      return Response.json({ ok: true, ref: reference, existing: true, message: 'This request has already been booked.' }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const duration = Number(booking.duration_minutes || 30);
    let zoomStatus: 'created' | 'not_configured' | 'not_required' | 'failed' = meetingType === 'phone' ? 'not_required' : 'not_configured';
    let calendarStatus: 'created' | 'not_configured' | 'failed' = 'not_configured';
    let zoom: Awaited<ReturnType<typeof createZoomMeeting>> = null;
    let calendar: Awaited<ReturnType<typeof createGoogleEvent>> = null;
    const integrationErrors: string[] = [];

    if (meetingType === 'zoom') {
      try {
        zoom = await createZoomMeeting({ startAt: start.toISOString(), duration, name, email });
        zoomStatus = zoom ? 'created' : 'not_configured';
      } catch { zoomStatus = 'failed'; integrationErrors.push('Zoom meeting creation failed'); }
    }

    try {
      calendar = await createGoogleEvent({
        startAt: start.toISOString(), endAt: new Date(start.getTime() + duration * 60_000).toISOString(),
        timezone, name, email, phone, company, purpose: bookingPurpose, meetingType,
      });
      calendarStatus = calendar ? 'created' : 'not_configured';
    } catch { calendarStatus = 'failed'; integrationErrors.push('Google Calendar event creation failed'); }

    await bookingRpc('set_booking_integrations', {
      p_reference: reference, p_zoom_meeting_id: zoom?.id || null, p_zoom_join_url: zoom?.joinUrl || null,
      p_zoom_start_url: zoom?.startUrl || null, p_zoom_status: zoomStatus,
      p_calendar_event_id: calendar?.id || null, p_calendar_status: calendarStatus,
      p_integration_error: integrationErrors.join('; ') || null,
    });

    const emailQueue = await processBookingNotifications(8).catch(() => ({ configured: false, processed: 0, sent: 0, failed: 0 }));
    return Response.json({
      ok: true, ref: reference, startAt: start.toISOString(), durationMinutes: duration,
      meetingType, zoomStatus, zoomJoinUrl: zoom?.joinUrl || null, calendarStatus,
      notificationProviderConfigured: emailQueue.configured,
      message: 'Your meeting time has been reserved.',
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    return failure(errorMessage(error), status === 409 ? 409 : status && status >= 400 && status < 500 ? status : 503);
  }
}
