import { failure, slots } from '../../../../lib/studio';
import { supabaseRequest } from '../../../../lib/supabase-rest';

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const from = params.get('from') || '';
  const to = params.get('to') || '';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return failure('Choose a valid date range.', 400);
  }

  const selected = slots().filter(slot => slot.slice(0, 10) >= from && slot.slice(0, 10) <= to);
  if (!selected.length) {
    return Response.json({ ok: true, slots: {} }, { headers: { 'Cache-Control': 'no-store' } });
  }

  const dates = [...new Set(selected.map(slot => slot.slice(0, 10)))];
  const query = new URLSearchParams({
    select: 'booking_date,booking_time',
    booking_date: 'in.(' + dates.join(',') + ')',
  });

  try {
    const response = await supabaseRequest('studio_bookings?' + query.toString(), { method: 'GET' });
    if (!response.ok) return failure('Availability is temporarily unavailable.', 503);

    const rows = await response.json() as Array<{ booking_date: string; booking_time: string }>;
    const taken = new Set(rows.map(row => row.booking_date + 'T' + row.booking_time.slice(0, 5)));
    const available: Record<string, string[]> = {};

    selected.forEach(slot => {
      if (taken.has(slot)) return;
      const date = slot.slice(0, 10);
      (available[date] ||= []).push(slot.slice(11));
    });

    return Response.json(
      { ok: true, slots: available },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch {
    return failure('Availability is temporarily unavailable.', 503);
  }
}
