import { createHash, timingSafeEqual } from 'node:crypto';
import { processBookingNotifications } from '../../../../lib/booking-notifications';
import { bookingRpc } from '../../../../lib/booking-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sameSecret(a: string, b: string) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

function isAuthorized(req: Request, expected: string | undefined) {
  const authorization = req.headers.get('authorization') || '';
  const received = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  return Boolean(expected && received && sameSecret(received, expected));
}

async function runNotifications() {
  try {
    const holds = await bookingRpc<Record<string, unknown>>('expire_booking_slot_holds').catch(() => ({ expired_count: 0 }));
    const result = await processBookingNotifications(50);
    return Response.json({ ok: true, expiredHolds: Number(holds.expired_count || 0), ...result }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ ok: false, error: 'Notification processing failed' }, { status: 503 });
  }
}

// Vercel Schedules invokes this GET endpoint with Authorization: Bearer CRON_SECRET.
export async function GET(req: Request) {
  if (!isAuthorized(req, process.env.CRON_SECRET)) {
    return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return runNotifications();
}

// Preserve the existing protected POST endpoint for manual and legacy callers.
export async function POST(req: Request) {
  if (!isAuthorized(req, process.env.BOOKING_REMINDER_CRON_TOKEN)) {
    return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }
  return runNotifications();
}
