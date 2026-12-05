import { failure } from '../../../../lib/studio';
import { bookingRpc, isAdminRequest } from '../../../../lib/booking-server';

type BriefListResult = { items?: unknown; total?: number };

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to access project briefs.', 401);

  try {
    const result = await bookingRpc<BriefListResult>('admin_list_contact_submissions');
    return Response.json({
      ok: true,
      briefs: Array.isArray(result?.items) ? result.items : [],
      total: Number(result?.total || 0),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Could not load new project briefs.', 503);
  }
}
