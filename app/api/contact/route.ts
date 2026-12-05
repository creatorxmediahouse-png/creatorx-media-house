import { failure, validEmail } from '../../../lib/studio';
import { supabaseRequest } from '../../../lib/supabase-rest';

export async function POST(req: Request) {
  const data = await req.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return failure('Please check your contact details.', 400);
  }

  const name = typeof data.name === 'string' ? data.name.trim() : '';
  const brief = typeof data.brief === 'string' ? data.brief.trim() : '';
  const services = Array.isArray(data.services)
    ? data.services.filter((value: unknown): value is string =>
        typeof value === 'string' && value.trim().length > 0 && value.length <= 80)
    : [];
  const budget = typeof data.budget === 'string' ? data.budget.trim() : null;

  if (
    !validEmail(data.email)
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
        email: data.email,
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

  // Keep existing Formspree email notifications as an optional secondary channel.
  // The database submission remains saved even if email delivery is unavailable.
  let emailSent = false;
  const formId = process.env.FORMSPREE_FORM_ID;
  if (formId) {
    try {
      const emailResponse = await fetch('https://formspree.io/f/' + encodeURIComponent(formId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name,
          email: data.email,
          message: brief,
          services,
          budget,
          reference: ref,
        }),
        cache: 'no-store',
      });
      emailSent = emailResponse.ok;
    } catch {
      emailSent = false;
    }
  }

  return Response.json({ ok: true, ref, emailSent });
}
