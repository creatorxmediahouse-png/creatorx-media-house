import { failure } from '../../../../lib/studio';
import { bookingRpc, errorMessage, isAdminRequest, localTimeToIso } from '../../../../lib/booking-server';
import { bookingMeetingType, createGoogleEvent, createZoomMeeting, deleteGoogleEvent, deleteZoomMeeting, updateGoogleEvent, updateZoomMeeting } from '../../../../lib/booking-integrations';
import { processBookingNotifications } from '../../../../lib/booking-notifications';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to manage bookings.', 401);
  const params = new URL(req.url).searchParams;
  const search = (params.get('search') || '').slice(0, 120);
  const status = params.get('status') || 'all';
  try {
    const [bookings, requests, settings] = await Promise.all([
      bookingRpc('admin_list_bookings', { p_search: search, p_status: status }),
      bookingRpc('admin_list_booking_requests'),
      bookingRpc('admin_get_availability_settings'),
    ]);
    return Response.json({ ok: true, bookings, requests, settings }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Could not load booking records.', 503);
  }
}

export async function PATCH(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to manage bookings.', 401);
  const data = await req.json().catch(() => null);
  if (!data || typeof data.reference !== 'string' || !['cancel', 'reschedule'].includes(data.action)) return failure('Check the booking update.', 400);
  try {
    const settings = await bookingRpc<Record<string, any>>('admin_get_availability_settings');
    const timezone = String(settings.timezone || 'Asia/Kolkata');
    let startAt: string | null = null;
    if (data.action === 'reschedule') {
      if (typeof data.startLocal !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.startLocal)) {
        return failure('Choose a valid new meeting time.', 400);
      }
      try { startAt = localTimeToIso(data.startLocal.slice(0, 10), data.startLocal.slice(11, 16), timezone); }
      catch { return failure('Choose a valid new meeting time.', 400); }
    }
    const booking = await bookingRpc<Record<string, any>>('admin_update_booking', {
      p_reference: data.reference, p_action: data.action,
      p_start_at: startAt,
      p_timezone: timezone, p_admin_email: process.env.CONTACT_NOTIFICATION_EMAIL || null,
    });
    const duration = Math.max(5, Math.round((Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 60000));
    const meetingType = bookingMeetingType(booking.purpose);
    const phoneCall = meetingType === 'phone';
    let zoomStatus = phoneCall ? 'not_required' : (booking.zoom_status || 'not_configured');
    let calendarStatus = booking.calendar_status || 'not_configured';
    const integrationErrors: string[] = [];

    if (data.action === 'cancel') {
      try { if (booking.zoom_meeting_id) await deleteZoomMeeting(String(booking.zoom_meeting_id)); } catch { integrationErrors.push('Zoom cancellation failed'); }
      try { if (booking.calendar_event_id) await deleteGoogleEvent(String(booking.calendar_event_id)); } catch { integrationErrors.push('Calendar cancellation failed'); }
      zoomStatus = phoneCall ? 'not_required' : (booking.zoom_meeting_id ? 'cancelled' : 'not_configured');
      calendarStatus = booking.calendar_event_id ? 'cancelled' : 'not_configured';
    } else {
      if (phoneCall) {
        zoomStatus = 'not_required';
      } else {
        try {
          if (booking.zoom_meeting_id) await updateZoomMeeting(String(booking.zoom_meeting_id), { startAt: new Date(booking.start_at).toISOString(), duration });
          else {
            const created = await createZoomMeeting({ startAt: new Date(booking.start_at).toISOString(), duration, name: String(booking.full_name), email: String(booking.email) });
            if (created) { booking.zoom_meeting_id = created.id; booking.zoom_join_url = created.joinUrl; booking.zoom_start_url = created.startUrl; }
          }
          zoomStatus = booking.zoom_meeting_id ? 'created' : 'not_configured';
        } catch { zoomStatus = 'failed'; integrationErrors.push('Zoom rescheduling failed'); }
      }

      try {
        if (booking.calendar_event_id) {
          await updateGoogleEvent(String(booking.calendar_event_id), {
            startAt: new Date(booking.start_at).toISOString(), endAt: new Date(booking.end_at).toISOString(), timezone,
          });
        } else {
          const created = await createGoogleEvent({
            startAt: new Date(booking.start_at).toISOString(), endAt: new Date(booking.end_at).toISOString(),
            timezone, name: String(booking.full_name), email: String(booking.email),
            phone: booking.phone, company: booking.company, purpose: booking.purpose, meetingType,
          });
          if (created) booking.calendar_event_id = created.id;
        }
        calendarStatus = booking.calendar_event_id ? 'created' : 'not_configured';
      } catch { calendarStatus = 'failed'; integrationErrors.push('Calendar rescheduling failed'); }
    }

    await bookingRpc('set_booking_integrations', {
      p_reference: data.reference,
      p_zoom_meeting_id: data.action === 'reschedule' ? booking.zoom_meeting_id || null : null,
      p_zoom_join_url: data.action === 'reschedule' ? booking.zoom_join_url || null : null,
      p_zoom_start_url: data.action === 'reschedule' ? booking.zoom_start_url || null : null,
      p_zoom_status: zoomStatus,
      p_calendar_event_id: data.action === 'reschedule' ? booking.calendar_event_id || null : null,
      p_calendar_status: calendarStatus,
      p_integration_error: integrationErrors.join('; ') || null,
    });
    await processBookingNotifications(10).catch(() => null);
    return Response.json({ ok: true, booking, zoomStatus, calendarStatus });
  } catch (error) {
    return failure(errorMessage(error), (error as Error & { status?: number }).status || 400);
  }
}
