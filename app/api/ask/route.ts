import { failure, validEmail } from '../../../lib/studio';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure('Please check your email and message, then try again.', 400);
  }

  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const message = typeof data.message === 'string' ? data.message.trim() : '';
  const website = typeof data.website === 'string' ? data.website.trim() : '';

  if (
    !validEmail(email)
    || !message
    || message.length > 5000
    || website
    || JSON.stringify(data).length > 7000
  ) {
    return failure('Please enter a valid email and a message under 5,000 characters.', 400);
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.CONTACT_NOTIFICATION_EMAIL;

  if (!apiKey || !from || !to) {
    console.error('CreatorX Ask Us email is not configured: missing Resend environment variables.');
    return failure('The email service is not configured yet. Please email creatorxmediahouse@gmail.com.', 503);
  }

  const reference = crypto.randomUUID();
  const source = typeof data.source === 'string' && data.source.length <= 80
    ? data.source
    : 'Website — Ask us';

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'creatorx-ask-' + reference,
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
          'Reference: ' + reference,
        ].join('\n'),
      }),
      cache: 'no-store',
    });

    if (!response.ok) {
      // Log only provider status; never log visitor messages, email addresses, or secrets.
      console.error('CreatorX Ask Us email failed. Resend status:', response.status);
      return failure('We could not send your question right now. Please email creatorxmediahouse@gmail.com.', 503);
    }

    return Response.json({ ok: true, reference });
  } catch {
    console.error('CreatorX Ask Us email request failed before Resend confirmed delivery.');
    return failure('The email service is temporarily unavailable. Please email creatorxmediahouse@gmail.com.', 503);
  }
}
