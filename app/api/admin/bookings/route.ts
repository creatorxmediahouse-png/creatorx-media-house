import { failure } from '../../../../lib/studio';
import { bookingRpc, errorMessage, isAdminRequest, localTimeToIso } from '../../../../lib/booking-server';
import {
  bookingMeetingType, createGoogleEvent, createZoomMeeting, deleteGoogleEvent, deleteZoomMeeting,
  updateGoogleEvent, updateZoomMeeting,
} from '../../../../lib/booking-integrations';
import { processBookingNotifications } from '../../../../lib/booking-notifications';

export const runtime = 'nodejs';

type AdminBookingUpdate = {
  id: string;
  reference: string;
  start_at: string;
  end_at: string;
  status: string;
  full_name: string;
  email: string;
  phone?: string | null;
  company?: string | null;
  purpose?: string | null;
  timezone: string;
  zoom_status?: string | null;
  calendar_status?: string | null;
  zoom_meeting_id?: string | null;
  zoom_join_url?: string | null;
  calendar_event_id?: string | null;
};

const ACTIONS = ['confirm', 'reject', 'cancel', 'reschedule'] as const;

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
  if (!data || typeof data.reference !== 'string' || !ACTIONS.includes(data.action)) {
    return failure('Check the booking update.', 400);
  }

  try {
    const settings = await bookingRpc<Record<string, unknown>>('admin_get_availability_settings');
    const timezone = String(settings.timezone || 'Asia/Kolkata');
    let startAt: string | null = null;

    if (data.action === 'reschedule') {
      if (typeof data.startLocal !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(data.startLocal)) {
        return failure('Choose a valid new meeting time.', 400);
      }
      try { startAt = localTimeToIso(data.startLocal.slice(0, 10), data.startLocal.slice(11, 16), timezone); }
      catch { return failure('Choose a valid new meeting time.', 400); }
    }

    const booking = await bookingRpc<AdminBookingUpdate>('admin_update_booking', {
      p_reference: data.reference,
      p_action: data.action,
      p_start_at: startAt,
      p_timezone: timezone,
      p_admin_email: process.env.CONTACT_NOTIFICATION_EMAIL || null,
    });

    const duration = Math.max(5, Math.round((Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 60000));
    const meetingType = bookingMeetingType(booking.purpose);
    const phoneCall = meetingType === 'phone';
    let zoomStatus = phoneCall ? 'not_required' : (booking.zoom_status || 'not_configured');
    let calendarStatus = booking.calendar_status || 'not_configured';
    let zoomMeetingId: string | null = booking.zoom_meeting_id || null;
    let zoomJoinUrl: string | null = booking.zoom_join_url || null;
    let zoomStartUrl: string | null = null;
    let calendarEventId: string | null = booking.calendar_event_id || null;
    const integrationErrors: string[] = [];

    const shouldActivateIntegrations = data.action === 'confirm'
      || (data.action === 'reschedule' && booking.status === 'confirmed');
    const shouldCancelIntegrations = data.action === 'cancel';

    if (shouldActivateIntegrations) {
      if (phoneCall) {
        zoomStatus = 'not_required';
        zoomMeetingId = null;
        zoomJoinUrl = null;
      } else {
        try {
          if (zoomMeetingId) {
            await updateZoomMeeting(zoomMeetingId, {
              startAt: new Date(booking.start_at).toISOString(),
              duration,
            });
            zoomStatus = 'created';
          } else {
            const created = await createZoomMeeting({
              startAt: new Date(booking.start_at).toISOString(),
              duration,
              name: String(booking.full_name),
              email: String(booking.email),
            });
            if (created) {
              zoomMeetingId = created.id;
              zoomJoinUrl = created.joinUrl;
              zoomStartUrl = created.startUrl;
              zoomStatus = 'created';
            } else {
              zoomStatus = 'not_configured';
            }
          }
        } catch {
          zoomStatus = 'failed';
          integrationErrors.push('Zoom meeting setup failed');
        }
      }

      try {
        if (calendarEventId) {
          await updateGoogleEvent(calendarEventId, {
            startAt: new Date(booking.start_at).toISOString(),
            endAt: new Date(booking.end_at).toISOString(),
            timezone,
          });
          calendarStatus = 'created';
        } else {
          const created = await createGoogleEvent({
            startAt: new Date(booking.start_at).toISOString(),
            endAt: new Date(booking.end_at).toISOString(),
            timezone,
            name: String(booking.full_name),
            email: String(booking.email),
            phone: booking.phone ?? undefined,
            company: booking.company ?? undefined,
            purpose: booking.purpose ?? undefined,
            meetingType,
          });
          if (created) {
            calendarEventId = created.id;
            calendarStatus = 'created';
          } else {
            calendarStatus = 'not_configured';
          }
        }
      } catch {
        calendarStatus = 'failed';
        integrationErrors.push('Google Calendar event setup failed');
      }
    } else if (shouldCancelIntegrations) {
      try { if (zoomMeetingId) await deleteZoomMeeting(zoomMeetingId); }
      catch { integrationErrors.push('Zoom cancellation failed'); }
      try { if (calendarEventId) await deleteGoogleEvent(calendarEventId); }
      catch { integrationErrors.push('Calendar cancellation failed'); }
      zoomStatus = phoneCall ? 'not_required' : (zoomMeetingId ? 'cancelled' : 'not_configured');
      calendarStatus = calendarEventId ? 'cancelled' : 'not_configured';
      zoomMeetingId = null;
      zoomJoinUrl = null;
      zoomStartUrl = null;
      calendarEventId = null;
    }

    // A pending reschedule does not create external meetings before the admin confirms it.
    if (shouldActivateIntegrations || shouldCancelIntegrations) {
      await bookingRpc('set_booking_integrations', {
        p_reference: data.reference,
        p_zoom_meeting_id: zoomMeetingId,
        p_zoom_join_url: zoomJoinUrl,
        p_zoom_start_url: zoomStartUrl,
        p_zoom_status: zoomStatus,
        p_calendar_event_id: calendarEventId,
        p_calendar_status: calendarStatus,
        p_integration_error: integrationErrors.join('; ') || null,
      });
    }

    await processBookingNotifications(10).catch(() => null);
    return Response.json({
      ok: true, booking, zoomStatus, calendarStatus,
      integrationErrors,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return failure(errorMessage(error), (error as Error & { status?: number }).status || 400);
  }
}
