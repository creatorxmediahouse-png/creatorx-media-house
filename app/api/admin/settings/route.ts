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
    || !Array.isArray(data.working_days) || data.working_days.length < 1
    || data.working_days.some((d: unknown) => !Number.isInteger(d) || Number(d) < 1 || Number(d) > 7)
    || new Set(data.working_days).size !== data.working_days.length
    || !/^\\d{2}:\\d{2}$/.test(data.start_time) || !/^\\d{2}:\\d{2}$/.test(data.end_time)) {
    return failure('Check the availability settings.', 400);
  }

  try {
    await bookingRpc('admin_save_availability_settings', { p_settings: data });

    // Read the row back from the database before acknowledging the save.
    // This prevents the admin UI from showing a success state for a no-op write.
    const persisted = await bookingRpc<Record<string, unknown>>('admin_get_availability_settings');
    const expectedDays = [...data.working_days].map(Number).sort((a: number, b: number) => a - b);
    const savedDays = Array.isArray(persisted?.working_days)
      ? [...persisted.working_days].map(Number).sort((a: number, b: number) => a - b)
      : [];

    if (!persisted || expectedDays.length !== savedDays.length
      || expectedDays.some((day, index) => day !== savedDays[index])) {
      return failure('The database did not confirm the selected working days. Your changes were not verified; please try saving again.', 503);
    }

    return Response.json({ ok: true, settings: persisted }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'Settings could not be saved. Please try again.';
    return failure(message, 400);
  }
}
