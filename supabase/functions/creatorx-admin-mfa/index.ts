import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const allowedOperations = new Set([
  "booking_admin_mfa_read",
  "booking_admin_mfa_write",
  "booking_admin_mfa_activate",
  "booking_admin_mfa_consume",
]);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);
  if (!supabaseUrl || !serviceRoleKey) return json({ ok: false, error: "MFA service is not configured" }, 503);

  let body: { operation?: unknown; args?: unknown };
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Invalid request body" }, 400); }

  const operation = typeof body.operation === "string" ? body.operation : "";
  if (!allowedOperations.has(operation)) return json({ ok: false, error: "Unsupported MFA operation" }, 400);

  const authorization = request.headers.get("authorization") || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token || token.length > 256) return json({ ok: false, error: "Unauthorized" }, 401);

  const args = body.args && typeof body.args === "object" && !Array.isArray(body.args)
    ? { ...(body.args as Record<string, unknown>) } : {};
  if (operation === "booking_admin_mfa_write") {
    if (typeof args.p_encrypted_secret !== "string" || args.p_encrypted_secret.length > 2048
      || typeof args.p_enabled !== "boolean") return json({ ok: false, error: "Invalid MFA enrollment data" }, 400);
  }
  if (operation === "booking_admin_mfa_activate" || operation === "booking_admin_mfa_consume") {
    if (!Number.isSafeInteger(args.p_step) || Number(args.p_step) < 1) return json({ ok: false, error: "Invalid authenticator time step" }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const verification = await supabase.rpc("verify_booking_api_token", { p_token: token });
  if (verification.error || verification.data !== true) return json({ ok: false, error: "Unauthorized" }, 401);

  args.p_token = token;
  const result = await supabase.rpc(operation, args);
  if (result.error) {
    const message = String(result.error.message || "MFA database request failed").slice(0, 180);
    return json({ ok: false, error: message }, 400);
  }
  return json({ ok: true, data: result.data });
});
