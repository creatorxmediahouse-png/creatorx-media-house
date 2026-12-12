import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// This endpoint exposes only the Supabase project URL and publishable key.
// The publishable key is designed for browser use and all table access is RLS-controlled.
export async function GET() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return NextResponse.json({ ok: false, error: 'Realtime availability is not configured.' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' },
    });
  }
  return NextResponse.json({ ok: true, url, key }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
