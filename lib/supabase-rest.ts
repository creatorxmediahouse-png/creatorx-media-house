const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

/**
 * Server-side PostgREST helper.
 * Only the publishable key is used here; access to each table is bounded by
 * PostgreSQL grants and Row Level Security policies in the migration.
 */
export async function supabaseRequest(path: string, init: RequestInit = {}) {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    throw new Error('Supabase configuration is missing');
  }

  const headers = new Headers(init.headers);
  headers.set('apikey', SUPABASE_PUBLISHABLE_KEY);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const endpoint = SUPABASE_URL.replace(/\\/+$/, '') + '/rest/v1/' + path.replace(/^\\/+/, '');
  return fetch(endpoint, {
    ...init,
    headers,
    cache: 'no-store',
  });
}
