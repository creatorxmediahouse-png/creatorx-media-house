# CreatorX Meeting Booking Engine

The booking engine is installed in the existing Supabase project `mioeepucdsplchoqmbjr` and Vercel project `creatorx-media`.

## Customer experience and API

- `/book`: responsive live-availability booking flow (day, time, details).
- `/api/booking/availability`: live availability. Accepts timezone and number of calendar days; retains the previous `from/to` response shape for the homepage widget.
- `/api/booking`: validates and reserves a slot transactionally.
- `/api/booking/requests`: saves preferred-time requests as pending only.
- `/api/booking/reminders`: token-protected outbox worker endpoint.
- `/admin`: private booking operations dashboard.

## Secure database boundary

All booking and administration data is held in new tables; the previous `contact_submissions` and `studio_bookings` remain untouched.

- `public.bookings`: appointments, status, timezones and provider references.
- `public.availability_settings`: working calendar policy.
- `public.blocked_dates`: date blocks and reasons.
- `public.booking_requests`: pending time requests.
- `public.booking_notifications`: idempotent email outbox/retry state.

RLS is enabled on these public tables and direct table access is revoked from browser roles. Privileged RPC execution is granted only to `service_role`. The only public operation is read-only slot availability. The Supabase Edge Function `creatorx-booking-api` uses the project service role internally; all mutating/admin operations require a server-only token whose hash is stored in the private `booking_private` schema. The Edge Function source is in `supabase/functions/creatorx-booking-api/index.ts`.

Booking creation validates the configured timezone, working days, time window, advance notice, daily limit, blocked dates and overlap inside a Postgres transaction with an advisory lock and idempotency key. Rate-limit buckets store a salted hash of the requester address rather than raw IPs.

## Booking Admin two-factor authentication

The private `/admin` dashboard requires the existing admin password and a six-digit TOTP code from an authenticator app. On first successful password entry, it creates a pending authenticator enrollment and displays a locally generated QR code plus a manual setup key. The admin session cookie is issued only after the first TOTP code is verified.

- TOTP secrets are encrypted with AES-256-GCM in the Next.js server using a key derived from `BOOKING_SESSION_SECRET`; only ciphertext is stored in `public.booking_admin_mfa`.
- The dedicated `creatorx-admin-mfa` Edge Function accepts only the four MFA storage/verification RPCs and authenticates the server-only `BOOKING_API_TOKEN`. It is separate from the existing booking Edge Function.
- TOTP uses SHA-1, six digits and 30-second steps, with a one-step clock-skew allowance. Database functions prevent reusing the same time step.
- The admin session signature uses a distinct purpose prefix and is not issued until TOTP succeeds. Every `/api/admin/*` data route continues to require that session.
- Supported authenticator apps include Google Authenticator and Microsoft Authenticator.

The new Edge Function must be deployed with JWT verification disabled because it performs its own bearer-token verification. Apply the `lock_booking_admin_totp_rpc` migration before enabling this flow so the SECURITY DEFINER MFA RPCs are executable only by `service_role`. The existing booking Edge Function and public visitor booking flow do not need to change.

## Default availability

The initial configuration is Asia/Kolkata, Monday–Friday, 10:00–18:00, 30-minute meetings, 30-minute slot intervals, 15-minute buffer, 120-minute minimum notice, 60-day advance window and six bookings per day. All are editable in the admin dashboard.

## Scheduled notifications

Supabase `pg_cron` runs the reminder worker every minute through `pg_net`; worker URL and token live in Supabase Vault. Jobs are claimed with `FOR UPDATE SKIP LOCKED`, sent with Resend idempotency keys and retried up to five attempts. The scheduler does not depend on a visitor opening the site.

## Provider credentials still needed

- **Resend:** `RESEND_API_KEY` and verified `send.creatorxmediahouse.com` DNS; sender is `notifications@send.creatorxmediahouse.com` and admin recipient is `creatorxmediahouse@gmail.com`.
- **Zoom Server-to-Server OAuth:** `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_USER_ID`.
- **Google Calendar OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`.

Without provider authorization the engine records `not_configured` and does not fabricate meeting links or calendar event IDs. The booking admin password, API token, cookie HMAC secret and cron token are encrypted Vercel variables; never copy real values into this repository.
