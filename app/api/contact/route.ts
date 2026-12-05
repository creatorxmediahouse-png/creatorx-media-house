import { failure, validEmail } from '../../../lib/studio';
import { supabaseRequest } from '../../../lib/supabase-rest';

async function sendResendNotification(input: {
  reference: string;
  name: string;
  email: string;
  brief: string;
  services: string[];
  budget: string | null;
}) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  const to = process.env.CONTACT_NOTIFICATION_EMAIL;

  if (!apiKey || !from || !to) {
    return { configured: false, sent: false };
  }

  const lines = [
    'A new enquiry was submitted through the CreatorX Media House website.',
    '',
    'Name: ' + input.name,
    'Email: ' + input.email,
    'Services: ' + (input.services.length ? input.services.join(', ') : 'Not specified'),
    'Budget: ' + (input.budget || 'Not specified'),
    '',
    'Project brief:',
    input.brief || 'No brief provided.',
    '',
    'Submission reference: ' + input.reference,
  ];

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'creatorx-contact-' + input.reference,
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: 'New CreatorX website enquiry — ' + input.name,
        text: lines.join('\n'),
      }),
      cache: 'no-store',
    });

    if (!response.ok) {
      // Do not log credentials or customer form contents.
      return { configured: true, sent: false };
    }

    return { configured: true, sent: true };
  } catch {
    return { configured: true, sent: false };
  }
}

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure('Please check your contact details.', 400);
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const brief = typeof data.brief === 'string' ? data.brief.trim() : '';
  const services = Array.isArray(data.services)
    ? data.services.filter((value: unknown): value is string =>
        typeof value === 'string' && value.trim().length > 0 && value.length <= 80)
    : [];
  const budget = typeof data.budget === 'string' ? data.budget.trim() : null;

  if (
    !validEmail(email)
    || !name
    || name.length > 120
    || brief.length > 8000
    || services.length > 20
    || (budget !== null && budget.length > 80)
    || Boolean(data.website)
    || JSON.stringify(data).length > 12000
  ) {
    return failure('Please check your contact details.', 400);
  }

  const ref = crypto.randomUUID();
  try {
    const saved = await supabaseRequest('contact_submissions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        reference: ref,
        name,
        email,
        brief: brief || null,
        services,
        budget,
        source: 'website',
      }),
    });

    if (!saved.ok) {
      return failure('We could not save your enquiry. Please try again.', 503);
    }
  } catch {
    return failure('The contact service is not configured yet. Please try again later.', 503);
  }

  const notification = await sendResendNotification({
    reference: ref,
    name,
    email,
    brief,
    services,
    budget,
  });

  // Keep Formspree as a temporary fallback while Resend is being configured.
  let emailSent = notification.sent;
  let emailProvider: 'resend' | 'formspree' | null = notification.sent ? 'resend' : null;

  if (!notification.configured && !notification.sent) {
    const formId = process.env.FORMSPREE_FORM_ID;
    if (formId) {
      try {
        const emailResponse = await fetch('https://formspree.io/f/' + encodeURIComponent(formId), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            name,
            email,
            message: brief,
            services,
            budget,
            reference: ref,
          }),
          cache: 'no-store',
        });
        emailSent = emailResponse.ok;
        emailProvider = emailSent ? 'formspree' : null;
      } catch {
        emailSent = false;
      }
    }
  }

  // Saving the enquiry is the primary operation. A mail-provider outage must not
  // make the visitor submit the same form again and create duplicate leads.
  return Response.json({ ok: true, ref, emailSent, emailProvider });
}
