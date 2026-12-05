import { createHash, timingSafeEqual } from 'node:crypto';
import { adminSessionValue, checkBookingRateLimit, isAdminRequest } from '../../../../lib/booking-server';

export const runtime = 'nodejs';

function equalSecret(a: string, b: string) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

export async function GET(req: Request) {
  return Response.json({ ok: true, authenticated: isAdminRequest(req) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  const supplied = typeof data?.password === 'string' ? data.password : '';
  const expected = process.env.BOOKING_ADMIN_PASSWORD || '';
  if (!expected || !process.env.BOOKING_SESSION_SECRET || !supplied || supplied.length > 256) {
    return Response.json({ ok: false, error: 'The password is incorrect.' }, { status: 401 });
  }
  try {
    if (!await checkBookingRateLimit(req, 'booking-admin-login', 8, 900)) {
      return Response.json({ ok: false, error: 'Too many sign-in attempts. Try again in 15 minutes.' }, { status: 429 });
    }
  } catch {
    return Response.json({ ok: false, error: 'Sign-in service is temporarily unavailable.' }, { status: 503 });
  }
  if (!equalSecret(supplied, expected)) {
    return Response.json({ ok: false, error: 'The password is incorrect.' }, { status: 401 });
  }
  const expires = Math.floor(Date.now() / 1000) + 8 * 60 * 60;
  const value = adminSessionValue(expires);
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
      'Set-Cookie': 'creatorx_booking_admin=' + encodeURIComponent(value) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800' + secure,
    },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ ok: true }), {
    headers: {
      'Content-Type': 'application/json',
      'Set-Cookie': 'creatorx_booking_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure',
    },
  });
}
