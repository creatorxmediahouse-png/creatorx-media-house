import { failure } from '../../../../lib/studio';
import {
  bookingRpc, bookingVisitorOwnerHash, checkBookingRateLimit, errorMessage, localTimeToIso, validTimezone,
} from '../../../../lib/booking-server';
import { getGoogleBusy } from '../../../../lib/booking-integrations';

export const runtime = 'nodejs';

function json(data: Record<string, unknown>, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

function ownerHash(value: unknown) {
  try { return bookingVisitorOwnerHash(value); }
  catch (error) { throw Object.assign(error instanceof Error ? error : new Error('Invalid booking session'), { status: 400 }); }
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('visitorToken');
  if (!token) return failure('Your booking session is missing. Choose a time again.', 400);
  try {
    const hold = await bookingRpc<Record<string, unknown>>('get_booking_hold', { p_owner_hash: ownerHash(token) });
    return json({ ok: true, hold });
  } catch (error) {
    return failure(errorMessage(error), (error as Error & { status?: number }).status || 400);
  }
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data) || JSON.stringify(data).length > 4000) {
    return failure('Please choose a valid meeting time.', 400);
  }
  if (data.website) return failure('Request could not be accepted.', 400);

  const timezone = typeof data.timeZone === 'string' ? data.timeZone : 'Asia/Kolkata';
  if (!validTimezone(timezone)) return failure('Choose a valid timezone.', 400);

  let startAt = typeof data.startAt === 'string' ? data.startAt : '';
  if (!startAt && typeof data.date === 'string' && typeof data.time === 'string') {
    try { startAt = localTimeToIso(data.date, data.time, timezone); }
    catch { return failure('Choose a valid date and time.', 400); }
  }
  if (!startAt || !Number.isFinite(Date.parse(startAt)) || Date.parse(startAt) <= Date.now()) {
    return failure('Choose a valid future meeting time.', 400);
  }

  try {
    const pOwnerHash = ownerHash(data.visitorToken);
    if (!await checkBookingRateLimit(req, 'booking-hold', 24, 3600)) {
      return failure('Too many time selections. Please try again later.', 429);
    }

    const settings = await bookingRpc<Record<string, unknown>>('admin_get_availability_settings');
    const minutes = Math.max(5, Number(settings.meeting_duration_minutes || 30));
    const endAt = new Date(Date.parse(startAt) + minutes * 60_000).toISOString();
    const busy = await getGoogleBusy(startAt, endAt);
    if (busy.some(interval => Date.parse(interval.start) < Date.parse(endAt) && Date.parse(interval.end) > Date.parse(startAt))) {
      return failure('That time is busy in the connected calendar. Please choose another slot.', 409);
    }

    const hold = await bookingRpc<Record<string, unknown>>('create_booking_hold', {
      p_start_at: new Date(startAt).toISOString(),
      p_timezone: timezone,
      p_owner_hash: pOwnerHash,
    });
    return json({
      ok: true,
      holdId: hold.hold_id,
      startAt: hold.start_at,
      endAt: hold.end_at,
      expiresAt: hold.expires_at,
      serverNow: hold.server_now,
      existing: hold.existing === true,
      durationMinutes: hold.duration_minutes || minutes,
    });
  } catch (error) {
    const status = (error as Error & { status?: number }).status;
    return failure(errorMessage(error), status === 409 ? 409 : status && status >= 400 && status < 500 ? status : 503);
  }
}

export async function DELETE(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure('Your booking session is invalid.', 400);
  }
  try {
    const result = await bookingRpc<Record<string, unknown>>('release_booking_hold', {
      p_owner_hash: ownerHash(data.visitorToken),
      p_hold_id: typeof data.holdId === 'string' ? data.holdId : null,
    });
    return json({ ok: true, released: result.released === true });
  } catch (error) {
    return failure(errorMessage(error), (error as Error & { status?: number }).status || 400);
  }
}
