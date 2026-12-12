import { bookingRpc } from './booking-server';
import { bookingMeetingType, bookingPurposeText } from './booking-integrations';

type Notification = {
  id: string; type: string; recipient: string;
  booking?: {
    reference: string; full_name: string; email: string; phone?: string | null;
    company?: string | null; purpose?: string | null; start_at: string; end_at: string;
    timezone: string; zoom_join_url?: string | null; status: string;
  } | null;
  request?: {
    reference: string; full_name: string; email: string; phone?: string | null;
    company?: string | null; purpose?: string | null; preferred_date?: string | null;
    preferred_time?: string | null; timezone: string; note?: string | null;
  } | null;
};

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]!));

function meetingTime(iso: string, timezone: string) {
  return new Intl.DateTimeFormat('en-IN', { timeZone: timezone, dateStyle: 'full', timeStyle: 'short' })
    .format(new Date(iso)) + ' (' + timezone + ')';
}

function emailContent(item: Notification) {
  const booking = item.booking;
  const request = item.request;
  const name = booking?.full_name || request?.full_name || 'there';
  const reference = booking?.reference || request?.reference || '';
  const joinUrl = booking?.zoom_join_url;
  const phoneCall = booking ? bookingMeetingType(booking.purpose) === 'phone' : false;
  const meetingTypeLabel = phoneCall ? 'Phone call' : 'Zoom video meeting';
  const time = booking ? meetingTime(booking.start_at, booking.timezone) : '';
  const duration = booking ? Math.round((Date.parse(booking.end_at) - Date.parse(booking.start_at)) / 60000) : 30;
  let subject = 'CreatorX Media House — Booking update';
  let heading = 'Your CreatorX appointment';
  let intro = 'Your appointment information is below.';
  if (item.type === 'admin_new_booking') {
    subject = (phoneCall ? 'New phone call request — ' : 'New video meeting request — ') + name;
    heading = 'New call · Pending confirmation';
    intro = phoneCall
      ? 'A visitor requested a phone call. The selected slot is reserved pending your confirmation.'
      : 'A visitor requested a Zoom video call. The selected slot is reserved pending your confirmation.';
  } else if (item.type === 'pending_confirmation') {
    subject = 'We received your CreatorX call request';
    heading = 'Call request received';
    intro = 'Your selected time is being held while our team reviews your request. Your call is not confirmed until CreatorX sends a confirmation.';
  } else if (item.type === 'customer_confirmation') {
    subject = 'Your CreatorX call is confirmed';
    heading = 'Your call is confirmed';
    intro = 'Your CreatorX call has been confirmed. Your meeting details are below.';
  } else if (item.type === 'rejected') {
    subject = 'Update on your CreatorX call request';
    heading = 'Call time unavailable';
    intro = 'We could not confirm the time you requested. Please reply to this email and we will help arrange another time.';
  } else if (item.type === 'admin_time_request') {
    subject = 'New requested meeting time — ' + name; heading = 'New time request';
    intro = 'A visitor requested a time. This is a pending request, not a confirmed booking.';
  } else if (item.type === 'reminder_24h') {
    subject = phoneCall ? 'Reminder: your CreatorX phone call is tomorrow' : 'Reminder: your CreatorX video meeting is tomorrow';
    heading = 'Your appointment is tomorrow';
    intro = phoneCall ? 'A reminder: the CreatorX team will call you tomorrow.' : 'A reminder about your upcoming CreatorX Zoom video meeting.';
  } else if (item.type === 'reminder_1h') {
    subject = phoneCall ? 'Reminder: your CreatorX phone call starts in one hour' : 'Reminder: your CreatorX video meeting starts in one hour';
    heading = 'Your appointment starts in one hour';
    intro = phoneCall ? 'The CreatorX team will call you in about one hour.' : 'Your CreatorX Zoom video meeting is coming up soon.';
  } else if (item.type === 'cancelled') {
    subject = 'Your CreatorX meeting has been cancelled'; heading = 'Meeting cancelled';
    intro = 'This CreatorX meeting has been cancelled.';
  } else if (item.type === 'rescheduled') {
    subject = 'Your CreatorX meeting has been rescheduled'; heading = 'Meeting rescheduled';
    intro = 'Your updated meeting details are below.';
  }

  const details: Array<[string, string]> = booking
    ? [
        ['Date & time', time],
        ['Duration', duration + ' minutes'],
        ['Meeting type', meetingTypeLabel],
        ['Email', booking.email],
        ['Phone', booking.phone || 'Not provided'],
        ['Company', booking.company || 'Not provided'],
        ['Purpose', bookingPurposeText(booking.purpose) || 'Not provided'],
        ['Reference', reference],
      ]
    : request ? [
        ['Preferred date', request.preferred_date || 'Flexible'],
        ['Preferred time', request.preferred_time || 'Flexible'],
        ['Timezone', request.timezone],
        ['Email', request.email],
        ['Phone', request.phone || 'Not provided'],
        ['Company', request.company || 'Not provided'],
        ['Purpose', request.purpose || 'Not provided'],
        ['Notes', request.note || 'None'],
        ['Reference', reference],
      ] : [];

  const rows = details.map(([label, value]) =>
    '<tr><td style="padding:10px 0;color:#8a827b;font-size:12px;border-bottom:1px solid #eee7df">' +
    escapeHtml(label) + '</td><td style="padding:10px 0;color:#1d1713;font-size:13px;text-align:right;border-bottom:1px solid #eee7df">' +
    escapeHtml(value) + '</td></tr>',
  ).join('');
  const zoom = joinUrl
    ? '<p style="margin:22px 0"><a href="' + escapeHtml(joinUrl) + '" style="display:inline-block;background:#ef5b2a;color:#160b03;text-decoration:none;font-weight:700;border-radius:999px;padding:13px 22px">Join Zoom meeting →</a></p>'
    : booking && phoneCall
      ? '<p style="margin:22px 0;padding:13px 15px;background:#fff4ec;border-radius:12px;color:#80513f;font-size:12px;line-height:1.6">Your phone call is scheduled. The CreatorX team will call you at ' + escapeHtml(booking.phone || 'the number you provided') + ' at the scheduled time.</p>'
      : booking ? '<p style="margin:22px 0;padding:13px 15px;background:#fff4ec;border-radius:12px;color:#80513f;font-size:12px;line-height:1.6">Your time is reserved. The Zoom meeting link will be sent separately once the video-meeting connection is enabled.</p>' : '';
  const html = '<div style="background:#f5f1ec;padding:32px 12px;font-family:Arial,sans-serif;color:#1d1713"><div style="max-width:600px;margin:auto;background:#fff;border-radius:22px;overflow:hidden"><div style="background:#f25623;padding:28px 32px"><div style="font-size:11px;letter-spacing:3px;font-weight:700">CREATORX MEDIA HOUSE</div><h1 style="margin:16px 0 0;font-size:28px;line-height:1.12">' + escapeHtml(heading) + '</h1></div><div style="padding:30px 32px"><p style="font-size:15px;line-height:1.65">' + escapeHtml(intro) + ' ' + escapeHtml(name) + '.</p><table style="width:100%;border-collapse:collapse">' + rows + '</table>' + zoom + '<p style="font-size:12px;color:#8a827b;line-height:1.6;margin-top:24px">Need to change your meeting? Reply to this email and include reference ' + escapeHtml(reference) + '.</p><p style="font-size:13px;font-weight:700;margin-top:26px">CreatorX Media House</p></div></div></div>';
  const text = [
    heading, '', intro, 'Name: ' + name,
    ...details.map(([label, value]) => label + ': ' + value),
    joinUrl ? 'Zoom: ' + joinUrl : booking && phoneCall ? 'Phone call: the CreatorX team will call ' + (booking.phone || 'the number provided') + ' at the scheduled time.' : booking ? 'Zoom link: will be sent separately after the video-meeting connection is enabled.' : '',
    'Reference: ' + reference,
  ].filter(Boolean).join('\n');
  return { subject, html, text };
}

async function sendOne(item: Notification) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) return { ok: false, configured: false };
  const content = emailContent(item);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
      'Idempotency-Key': 'creatorx-booking-notification-' + item.id,
    },
    body: JSON.stringify({ from, to: [item.recipient], subject: content.subject, html: content.html, text: content.text }),
    cache: 'no-store',
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, id: data.id as string | undefined, error: data.message || data.name || 'Resend delivery failed', configured: true };
}

export async function processBookingNotifications(limit = 25) {
  if (!process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL) return { configured: false, processed: 0, sent: 0, failed: 0 };
  const items = await bookingRpc<Notification[]>('claim_due_booking_notifications', { p_limit: limit });
  let sent = 0; let failed = 0;
  for (const item of Array.isArray(items) ? items : []) {
    try {
      const result = await sendOne(item);
      await bookingRpc('finish_booking_notification', {
        p_id: item.id, p_success: result.ok, p_provider_message_id: result.id || null,
        p_error: result.ok ? null : result.error,
      });
      if (result.ok) sent += 1; else failed += 1;
    } catch (error) {
      failed += 1;
      await bookingRpc('finish_booking_notification', {
        p_id: item.id, p_success: false,
        p_error: error instanceof Error ? error.message : 'Email delivery failed',
      }).catch(() => null);
    }
  }
  return { configured: true, processed: items.length, sent, failed };
}
