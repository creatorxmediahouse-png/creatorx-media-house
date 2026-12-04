const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SECRET_KEY = process.env.SUPABASE_SECRET_KEY;

/**
 * Private, server-only Supabase REST client.
 * The secret key bypasses RLS, so it must never be exposed to browser code.
 * Database access is available only through the validated Next.js API routes.
 */
export async function supabaseRequest(path: string, init: RequestInit = {}) {
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error('Supabase server configuration is missing');
  }

  const headers = new Headers(init.headers);
  headers.set('apikey', SUPABASE_SECRET_KEY);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const endpoint = SUPABASE_URL.replace(/\/+$/, '') + '/rest/v1/' + path.replace(/^\/+/, '');
  return fetch(endpoint, {
    ...init,
    headers,
    cache: 'no-store',
  });
}
