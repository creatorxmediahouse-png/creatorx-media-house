import { failure } from '../../../../lib/studio';
import { bookingRpc, isAdminRequest } from '../../../../lib/booking-server';

function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export async function POST(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to block dates.', 401);
  const data = await req.json().catch(() => null);
  if (!validDate(data?.date) || typeof data?.reason !== 'string' || data.reason.length > 160) return failure('Enter a valid blocked date.', 400);
  try {
    await bookingRpc('admin_block_date', { p_date: data.date, p_reason: data.reason, p_block: true });
    return Response.json({ ok: true });
  } catch { return failure('Could not block that date.', 503); }
}

export async function DELETE(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to unblock dates.', 401);
  const date = new URL(req.url).searchParams.get('date');
  if (!validDate(date)) return failure('Choose a valid date.', 400);
  try {
    await bookingRpc('admin_block_date', { p_date: date, p_reason: '', p_block: false });
    return Response.json({ ok: true });
  } catch { return failure('Could not unblock that date.', 503); }
}
