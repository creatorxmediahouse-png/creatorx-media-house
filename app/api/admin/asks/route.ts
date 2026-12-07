import { failure } from '../../../../lib/studio';
import { bookingRpc, isAdminRequest } from '../../../../lib/booking-server';

type AskListResult = { items?: unknown; total?: number };

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to access Ask Us questions.', 401);

  try {
    const result = await bookingRpc<AskListResult>('admin_list_ask_submissions');
    return Response.json({
      ok: true,
      asks: Array.isArray(result?.items) ? result.items : [],
      total: Number(result?.total || 0),
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Could not load Ask Us questions.', 503);
  }
}
