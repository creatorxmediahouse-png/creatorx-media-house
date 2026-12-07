import { bookingRpc, checkBookingRateLimit } from '../../../lib/booking-server';
import { failure, validEmail } from '../../../lib/studio';

export const runtime = 'nodejs';

type SavedAsk = { id: string; reference: string; created_at: string };

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure('Please check your email and message, then try again.', 400);
  }

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const message = typeof data.message === 'string' ? data.message.trim() : '';
  const website = typeof data.website === 'string' ? data.website.trim() : '';
  const source = typeof data.source === 'string' && data.source.trim().length <= 80
    ? data.source.trim()
    : 'FAQ — Ask us';

  if (
    !validEmail(email)
    || !message
    || message.length > 5000
    || website
    || JSON.stringify(data).length > 7000
  ) {
    return failure('Please enter a valid email and a message under 5,000 characters.', 400);
  }

  try {
    const allowed = await checkBookingRateLimit(req, 'ask_us', 8, 3600);
    if (!allowed) return failure('Please wait before sending another question.', 429);

    const saved = await bookingRpc<SavedAsk>('create_ask_submission', {
      p_email: email,
      p_message: message,
      p_source: source,
    });

    let emailStatus: 'sent' | 'failed' | 'not_configured' = 'not_configured';
    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.RESEND_FROM_EMAIL;
    const to = process.env.CONTACT_NOTIFICATION_EMAIL;

    if (apiKey && from && to) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: 'Bearer ' + apiKey,
            'Content-Type': 'application/json',
            'Idempotency-Key': 'creatorx-ask-' + saved.reference,
          },
          body: JSON.stringify({
            from,
            to: [to],
            reply_to: email,
            subject: 'New question from CreatorX website',
            text: [
              'A visitor sent a question through the CreatorX Media House website.',
              '',
              'Visitor email: ' + email,
              'Source: ' + source,
              '',
              'Question:',
              message,
              '',
              'Reference: ' + saved.reference,
            ].join('\\n'),
          }),
          cache: 'no-store',
        });
        emailStatus = response.ok ? 'sent' : 'failed';
        if (!response.ok) console.error('CreatorX Ask Us notification failed. Resend status:', response.status);
      } catch {
        emailStatus = 'failed';
        console.error('CreatorX Ask Us notification request failed.');
      }
    } else {
      console.error('CreatorX Ask Us notification is not configured; the question was saved.');
    }

    try {
      await bookingRpc<boolean>('update_ask_submission_email_status', {
        p_reference: saved.reference,
        p_email_status: emailStatus,
      });
    } catch {
      console.error('CreatorX Ask Us email status could not be updated; the question remains saved.');
    }

    return Response.json({
      ok: true,
      reference: saved.reference,
      emailStatus,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : 0;
    if (status === 429) return failure('Please wait before sending another question.', 429);
    console.error('CreatorX Ask Us question could not be saved.');
    return failure('We could not save your question right now. Please try again shortly.', 503);
  }
}
