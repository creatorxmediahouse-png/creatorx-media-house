# CreatorX Meeting Booking Engine

The production booking engine is installed in the existing Supabase project `mioeepucdsplchoqmbjr` and exposed through the existing Next.js/Vercel project `creatorx-media`.

## Customer paths

- `/book`: responsive three-step booking experience (day, time, visitor details).
- `/api/booking/availability`: live availability from Postgres. Accepts `timezone` and `days`; preserves the former `from` / `to` response for the homepage widget.
- `/api/booking`: server-validated, idempotent reservation.
- `/api/booking/requests`: non-confirming preferred-time requests.
- `/api/booking/reminders`: token-protected scheduled notification worker.

## Private administration

- `/admin`: password-protected dashboard.
- `/api/admin/auth`: login/logout, signed HttpOnly SameSite cookie, eight-hour expiry.
- `/api/admin/bookings`: list, search, cancellation and rescheduling.
- `/api/admin/settings`: working hours, timezone, duration, buffer, booking window, limit and working days.
- `/api/admin/blocked-dates`: holiday/date blocking.
- `/api/admin/requests`: pending visitor requests.

The dashboard password is stored in Vercel as an encrypted server-side variable. Rotate it by changing `BOOKING_ADMIN_PASSWORD` in Vercel and redeploying.

## Database model

New tables are isolated from the existing website forms and legacy `studio_bookings` data:

- `public.bookings`: confirmed/cancelled/completed appointments and meeting-provider references.
- `public.availability_settings`: singleton working-hours policy (initial default: Asia/Kolkata, weekdays, 10:00–18:00, 30-minute appointments, 15-minute buffer, 120-minute advance notice, 60-day window, six bookings/day).
- `public.blocked_dates`: blocked dates and reasons.
- `public.booking_requests`: preferred-time requests with `pending` state.
- `public.booking_notifications`: idempotent notification outbox with processing/retry state.

RLS is enabled and direct client table privileges are revoked. Public visitors can call only the safe availability function and the existing legacy form flows. Reservation and admin RPCs require a server-only `BOOKING_API_TOKEN` verified against a hash in the non-exposed `booking_private` schema. Booking insertion and overlap validation run under a Postgres transaction-level advisory lock. A separate privacy-preserving rate-limit bucket stores hashes, not raw visitor IP addresses.

## Scheduled processing

Supabase `pg_cron` runs the reminder worker every minute through `pg_net`. The URL and bearer secret are stored in Supabase Vault under:

- `cx_booking_reminder_url_20261205`
- `cx_booking_reminder_token_20261205`

The token is synchronized to the encrypted Vercel variable `BOOKING_REMINDER_CRON_TOKEN`. Notification jobs use an idempotency key at Resend and retry failures up to five attempts. The scheduler does not depend on visitors opening the site.

## Optional provider credentials

Add these only after the respective provider app/account is authorized. Never use `NEXT_PUBLIC_` for secrets.

**Resend:** `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CONTACT_NOTIFICATION_EMAIL`. The current sender is `notifications@send.creatorxmediahouse.com`; verify the sending domain and set the API key before email delivery is live.

**Zoom Server-to-Server OAuth:** `ZOOM_ACCOUNT_ID`, `ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_USER_ID`.

**Google Calendar OAuth:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_CALENDAR_ID`.

When Zoom or Google credentials are absent, bookings remain internal reservations and integrations are marked `not_configured`; the code does not fabricate meeting links or calendar event IDs.

## Applied Supabase migration history

The live project records the booking rollout under the following migration names: `creatorx_booking_tables`, `creatorx_booking_availability_rpc`, `creatorx_booking_create_and_integrations`, `creatorx_booking_admin_functions`, `creatorx_booking_notification_worker_rpcs`, `creatorx_booking_admin_blocked_dates`, `creatorx_booking_timezone_validation`, `creatorx_booking_rate_limiting`, and `creatorx_booking_notifications_without_zoom_dependency`. Extensions, Vault secrets and the cron schedule are also installed in the connected project.

The original `contact_submissions` and `studio_bookings` tables and the contact-form route are preserved.
