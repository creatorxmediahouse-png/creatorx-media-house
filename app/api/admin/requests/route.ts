import { failure } from '../../../../lib/studio';
import { bookingRpc, isAdminRequest } from '../../../../lib/booking-server';

export async function GET(req: Request) {
  if (!isAdminRequest(req)) return failure('Sign in to view booking requests.', 401);
  try {
    const requests = await bookingRpc('admin_list_booking_requests');
    return Response.json({ ok: true, requests }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return failure('Could not load requests.', 503);
  }
}
