import { failure, validEmail } from '../../../../lib/studio';
import { bookingRpc, checkBookingRateLimit, validTimezone } from '../../../../lib/booking-server';
import { processBookingNotifications } from '../../../../lib/booking-notifications';

export const runtime = 'nodejs';

function validDate(value: unknown): value is string | null {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 6000 || data.website) {
    return failure('Please check your request.', 400);
  }
  const name = typeof (data.name || data.fullName) === 'string' ? String(data.name || data.fullName).trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const timezone = typeof (data.timeZone || data.timezone) === 'string' ? String(data.timeZone || data.timezone) : 'Asia/Kolkata';
  const date = data.preferredDate || data.date || null;
  const time = data.preferredTime || data.time || null;
  const note = typeof (data.note || data.brief) === 'string' ? String(data.note || data.brief).trim() : '';
  const phone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const company = typeof data.company === 'string' ? data.company.trim() : '';
  const purpose = typeof data.purpose === 'string' ? data.purpose.trim() : '';

  if (!name || name.length > 120 || !validEmail(email) || phone.length > 40 || company.length > 160
    || purpose.length > 2000 || note.length > 2000 || !validTimezone(timezone)
    || !validDate(date) || (time !== null && (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))) {
    return failure('Please check your details and preferred time.', 400);
  }

  try {
    if (!await checkBookingRateLimit(req, 'booking-time-request', 5, 3600)) return failure('Too many requests. Please try again later.', 429);
    const result = await bookingRpc<{ reference: string; status: string }>('create_booking_request', {
      p_preferred_date: date, p_preferred_time: time, p_timezone: timezone,
      p_full_name: name, p_email: email, p_phone: phone || null, p_company: company || null,
      p_purpose: purpose || null, p_note: note || null,
      p_admin_email: process.env.CONTACT_NOTIFICATION_EMAIL || null,
    });
    const emailQueue = await processBookingNotifications(5).catch(() => ({ configured: false }));
    return Response.json({ ok: true, ref: result.reference, status: 'pending', notificationConfigured: emailQueue.configured });
  } catch {
    return failure('Your request could not be saved. Please try again.', 503);
  }
}
