import { failure } from '../../../../lib/studio';
import { publicBookingRpc, validTimezone } from '../../../../lib/booking-server';
import { getGoogleBusy } from '../../../../lib/booking-integrations';

export const runtime = 'nodejs';

type Slot = { time: string; startAt: string };
type Day = { date: string; available: boolean; slots: Slot[] };

function daysBetween(start: string, end: string) {
  return Math.floor((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86_400_000) + 1;
}

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const legacy = params.has('from') || params.has('to');
  const from = params.get('from') || '';
  const to = params.get('to') || '';
  const timezone = params.get('timezone') || 'Asia/Kolkata';
  if (!validTimezone(timezone)) return failure('Choose a valid timezone.', 400);

  let daysCount = Number(params.get('days') || 15);
  if (legacy) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
      return failure('Choose a valid date range.', 400);
    }
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    daysCount = daysBetween(today, to);
    if (daysCount < 1 || daysCount > 31) return failure('Choose a date range within the booking window.', 400);
  }
  if (!Number.isInteger(daysCount) || daysCount < 1 || daysCount > 31) return failure('Choose a valid number of days.', 400);

  try {
    const availability = await publicBookingRpc<{ timezone: string; days: Day[]; openDays: number; totalDays: number; meetingDurationMinutes?: number }>(
      'get_booking_availability',
      { p_timezone: timezone, p_days: daysCount },
    );
    let dayList = Array.isArray(availability.days) ? availability.days : [];
    if (legacy) dayList = dayList.filter(day => day.date >= from && day.date <= to);

    const allSlots = dayList.flatMap(day => day.slots || []);
    if (allSlots.length) {
      const min = allSlots.reduce((a, b) => Date.parse(a.startAt) < Date.parse(b.startAt) ? a : b);
      const max = allSlots.reduce((a, b) => Date.parse(a.startAt) > Date.parse(b.startAt) ? a : b);
      const busy = await getGoogleBusy(min.startAt, new Date(Date.parse(max.startAt) + (availability.meetingDurationMinutes || 30) * 60_000).toISOString());
      if (busy.length) {
        dayList = dayList.map(day => {
          const slots = (day.slots || []).filter(slot => {
            const start = Date.parse(slot.startAt);
            const end = start + (availability.meetingDurationMinutes || 30) * 60_000;
            return !busy.some(interval => Date.parse(interval.start) < end && Date.parse(interval.end) > start);
          });
          return { ...day, slots, available: slots.length > 0 };
        });
      }
    }

    if (legacy) {
      const slots: Record<string, string[]> = {};
      for (const day of dayList) slots[day.date] = (day.slots || []).map(slot => slot.time);
      return Response.json({ ok: true, slots, days: dayList, openDays: dayList.filter(day => day.available).length, totalDays: dayList.length }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return Response.json({ ok: true, ...availability, days: dayList, openDays: dayList.filter(day => day.available).length }, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return failure('Availability is temporarily unavailable. Please try again.', 503);
  }
}
