import { failure } from '../../../../lib/studio';
import { bookingRpc, isAdminRequest, validTimezone } from '../../../../lib/booking-server';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to manage availability.', 401);
  try {
    const [settings, blockedDates] = await Promise.all([
      bookingRpc('admin_get_availability_settings'),
      bookingRpc('admin_list_blocked_dates'),
    ]);
    return Response.json({ ok: true, settings, blockedDates }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Could not load availability settings.', 503);
  }
}

export async function PATCH(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to manage availability.', 401);
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data) || !validTimezone(data.timezone)
    || !Array.isArray(data.working_days) || data.working_days.length < 1 || data.working_days.some((d: unknown) => !Number.isInteger(d) || Number(d) < 1 || Number(d) > 7)
    || !/^\d{2}:\d{2}$/.test(data.start_time) || !/^\d{2}:\d{2}$/.test(data.end_time)) {
    return failure('Check the availability settings.', 400);
  }
  try {
    const settings = await bookingRpc('admin_save_availability_settings', { p_settings: data });
    return Response.json({ ok: true, settings });
  } catch {
    return failure('Settings were not saved. Check working hours and limits.', 400);
  }
}
