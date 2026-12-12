import { createClient } from "npm:@supabase/supabase-js@2";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const publicOperations = new Set(["get_booking_availability"]);
const privilegedOperations = new Set([
  "consume_booking_rate_limit",
  "create_booking",
  "create_booking_hold",
  "get_booking_hold",
  "release_booking_hold",
  "expire_booking_slot_holds",
  "submit_booking_from_hold",
  "create_booking_request",
  "set_booking_integrations",
  "admin_list_bookings",
  "admin_list_booking_requests",
  "admin_list_contact_submissions",
  "create_ask_submission",
  "admin_list_ask_submissions",
  "update_ask_submission_email_status",
  "admin_get_availability_settings",
  "admin_save_availability_settings",
  "admin_block_date",
  "admin_list_blocked_dates",
  "admin_update_booking",
  "claim_due_booking_notifications",
  "finish_booking_notification",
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
  if (!supabaseUrl || !serviceRoleKey) return json({ ok: false, error: "Booking database service is not configured" }, 503);

  let body: { operation?: unknown; args?: unknown };
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Invalid request body" }, 400); }

  const operation = typeof body.operation === "string" ? body.operation : "";
  if (!publicOperations.has(operation) && !privilegedOperations.has(operation)) {
    return json({ ok: false, error: "Unsupported booking operation" }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const args = body.args && typeof body.args === "object" && !Array.isArray(body.args)
    ? { ...(body.args as Record<string, unknown>) } : {};

  if (publicOperations.has(operation)) {
    const timezone = typeof args.p_timezone === "string" ? args.p_timezone : "Asia/Kolkata";
    const days = Number(args.p_days ?? 15);
    if (timezone.length > 80 || !Number.isInteger(days) || days < 1 || days > 31) {
      return json({ ok: false, error: "Invalid availability request" }, 400);
    }
  } else {
    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token || token.length > 256) return json({ ok: false, error: "Unauthorized" }, 401);
    const verification = await supabase.rpc("verify_booking_api_token", { p_token: token });
    if (verification.error || verification.data !== true) return json({ ok: false, error: "Unauthorized" }, 401);
    args.p_api_token = token;
  }

  const result = await supabase.rpc(operation, args);
  if (result.error) {
    const message = String(result.error.message || "Booking database request failed").slice(0, 240);
    const conflict = result.error.code === "23P01" || /already been booked|conflict/i.test(message);
    return json({ ok: false, error: message, code: result.error.code }, conflict ? 409 : 400);
  }
  return json({ ok: true, data: result.data });
});
