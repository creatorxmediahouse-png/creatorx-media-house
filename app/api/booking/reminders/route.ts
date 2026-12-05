import { createHash, timingSafeEqual } from 'node:crypto';
import { processBookingNotifications } from '../../../../lib/booking-notifications';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sameSecret(a: string, b: string) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export async function POST(req: Request) {
  const expected = process.env.BOOKING_REMINDER_CRON_TOKEN;
  const authorization = req.headers.get('authorization') || '';
  const received = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!expected || !received || !sameSecret(received, expected)) {
    return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const result = await processBookingNotifications(50);
    return Response.json({ ok: true, ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ ok: false, error: 'Notification processing failed' }, { status: 503 });
  }
}
