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
    || !/^\d{2}:\d{2}$/.test(data.start_time) || !/^\d{2}:\d{2}$/.test(data.end_time)) {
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
    const numericFields = [
      'slot_interval_minutes',
      'meeting_duration_minutes',
      'buffer_minutes',
      'min_advance_minutes',
      'max_advance_days',
      'daily_limit',
    ] as const;
    const mismatches: string[] = [];

    if (!persisted || String(persisted.timezone) !== String(data.timezone)) mismatches.push('timezone');
    if (expectedDays.length !== savedDays.length
      || expectedDays.some((day, index) => day !== savedDays[index])) mismatches.push('working days');
    if (String(persisted?.start_time ?? '').slice(0, 5) !== String(data.start_time).slice(0, 5)) mismatches.push('start time');
    if (String(persisted?.end_time ?? '').slice(0, 5) !== String(data.end_time).slice(0, 5)) mismatches.push('end time');

    for (const field of numericFields) {
      if (Number(persisted?.[field]) !== Number(data[field])) mismatches.push(field.replaceAll('_', ' '));
    }

    if (mismatches.length) {
      return failure('The database did not confirm these settings: ' + mismatches.join(', ') + '. Your changes were not verified; please save again.', 503);
    }

    return Response.json({ ok: true, settings: persisted }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 200) : 'Settings could not be saved. Please try again.';
    return failure(message, 400);
  }
}
