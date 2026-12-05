import { createHash, timingSafeEqual } from 'node:crypto';
import {
  adminMfaRpc, adminSessionValue, checkBookingRateLimit, isAdminPreAuthRequest,
  isAdminRequest, preAuthSessionValue,
} from '../../../../lib/booking-server';
import { createTotpSecret, decryptTotpSecret, encryptTotpSecret, totpUri, verifyTotp } from '../../../../lib/admin-mfa';

export const runtime = 'nodejs';

type MfaState = { encrypted_secret: string | null; enabled: boolean; last_used_step: number | null };

function equalSecret(a: string, b: string) {
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}
function cookieFlags(req: Request) {
  return new URL(req.url).protocol === 'https:' ? '; Secure' : '';
}
function preAuthCookie(req: Request) {
  const expires = Math.floor(Date.now() / 1000) + 5 * 60;
  return 'creatorx_booking_admin_pre_auth=' + encodeURIComponent(preAuthSessionValue(expires)) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=300' + cookieFlags(req);
}
function sessionCookie(req: Request) {
  const expires = Math.floor(Date.now() / 1000) + 8 * 60 * 60;
  return 'creatorx_booking_admin=' + encodeURIComponent(adminSessionValue(expires)) + '; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800' + cookieFlags(req);
}
function clearPreAuthCookie() {
  return 'creatorx_booking_admin_pre_auth=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Secure';
}

export async function GET(req: Request) {
  return Response.json({ ok: true, authenticated: isAdminRequest(req) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object') return Response.json({ ok: false, error: 'Invalid sign-in request.' }, { status: 400 });

  if (typeof data.password === 'string') {
    const supplied = data.password;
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

    try {
      const state = await adminMfaRpc<MfaState>('booking_admin_mfa_read');
      const headers = new Headers({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': preAuthCookie(req) });
      if (state.enabled) {
        return new Response(JSON.stringify({ ok: true, requiresTotp: true }), { headers });
      }
      const secret = state.encrypted_secret ? decryptTotpSecret(state.encrypted_secret) : createTotpSecret();
      if (!state.encrypted_secret) {
        await adminMfaRpc('booking_admin_mfa_write', { p_encrypted_secret: encryptTotpSecret(secret), p_enabled: false });
      }
      return new Response(JSON.stringify({
        ok: true, requiresEnrollment: true, otpauthUri: totpUri(secret), secret,
      }), { headers });
    } catch {
      return Response.json({ ok: false, error: 'Two-factor authentication storage is unavailable. No admin session was created.' }, { status: 503 });
    }
  }

  if (typeof data.code === 'string') {
    if (!isAdminPreAuthRequest(req)) {
      return Response.json({ ok: false, error: 'Your sign-in step expired. Enter your password again.' }, { status: 401 });
    }
    try {
      if (!await checkBookingRateLimit(req, 'booking-admin-mfa', 8, 900)) {
        return Response.json({ ok: false, error: 'Too many verification attempts. Try again in 15 minutes.' }, { status: 429 });
      }
      const state = await adminMfaRpc<MfaState>('booking_admin_mfa_read');
      if (!state.encrypted_secret) return Response.json({ ok: false, error: 'Authenticator setup has expired. Sign in again.' }, { status: 401 });
      const secret = decryptTotpSecret(state.encrypted_secret);
      const step = verifyTotp(secret, data.code);
      if (step === null) return Response.json({ ok: false, error: 'That authenticator code is incorrect or expired.' }, { status: 401 });

      const activated = state.enabled
        ? await adminMfaRpc<boolean>('booking_admin_mfa_consume', { p_step: step })
        : await adminMfaRpc<boolean>('booking_admin_mfa_activate', { p_step: step });
      if (!activated) return Response.json({ ok: false, error: 'That code has already been used. Enter the newest code from your app.' }, { status: 409 });

      const headers = new Headers({
        'Content-Type': 'application/json', 'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie(req),
      });
      headers.append('Set-Cookie', clearPreAuthCookie());
      return new Response(JSON.stringify({ ok: true, authenticated: true }), { headers });
    } catch {
      return Response.json({ ok: false, error: 'Authenticator verification is temporarily unavailable.' }, { status: 503 });
    }
  }

  return Response.json({ ok: false, error: 'Enter your admin password or authenticator code.' }, { status: 400 });
}

export async function DELETE(req: Request) {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Set-Cookie': 'creatorx_booking_admin=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0' + cookieFlags(req),
  });
  headers.append('Set-Cookie', clearPreAuthCookie());
  return new Response(JSON.stringify({ ok: true }), { headers });
}
