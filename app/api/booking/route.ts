import { failure, slots, validCalendarDate, validEmail } from '../../../lib/studio';
import { supabaseRequest } from '../../../lib/supabase-rest';

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 5000) {
    return failure('Check your booking details.', 400);
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const date = data.date;
  const time = data.time;
  const note = typeof data.note === 'string' ? data.note.trim() : '';
  const timeZone = typeof data.timeZone === 'string' ? data.timeZone : null;

  if (
    !validCalendarDate(date)
    || typeof time !== 'string'
    || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)
    || !slots().includes(date + 'T' + time)
    || !name
    || name.length > 120
    || !validEmail(data.email)
    || note.length > 3000
    || (timeZone !== null && timeZone.length > 100)
  ) {
    return failure('Check your booking details and choose an available time.', 400);
  }

  const ref = crypto.randomUUID();
  try {
    const saved = await supabaseRequest('studio_bookings', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        reference: ref,
        booking_date: date,
        booking_time: time,
        name,
        email: data.email,
        note: note || null,
        client_timezone: timeZone,
      }),
    });

    if (saved.status === 409) {
      return failure('This time has already been booked. Please choose another slot.', 409);
    }
    if (!saved.ok) {
      return failure('Booking service unavailable. Please try again.', 503);
    }

    return Response.json({ ok: true, ref });
  } catch {
    return failure('Booking service is not configured yet. Please try again later.', 503);
  }
}
