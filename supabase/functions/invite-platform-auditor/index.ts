import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...cors, "Content-Type": "application/json" } });
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !serviceKey || !anonKey || !authorization) return new Response(JSON.stringify({ error: "Server configuration or authorization missing" }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });

  const callerClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: callerData, error: callerError } = await callerClient.auth.getUser();
  if (callerError || callerData.user?.app_metadata?.role !== "admin") return new Response(JSON.stringify({ error: "Only the platform administrator may invite the auditor" }), { status: 403, headers: { ...cors, "Content-Type": "application/json" } });

  const { email, display_name } = await req.json().catch(() => ({}));
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const displayName = typeof display_name === "string" ? display_name.trim().slice(0, 120) : "الجهة الرقابية العليا";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) return new Response(JSON.stringify({ error: "A valid email address is required" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(normalizedEmail, { data: { display_name: displayName } });
  if (inviteError || !invited.user) return new Response(JSON.stringify({ error: inviteError?.message || "Invitation failed" }), { status: 400, headers: { ...cors, "Content-Type": "application/json" } });

  const { error: roleError } = await admin.auth.admin.updateUserById(invited.user.id, { app_metadata: { ...invited.user.app_metadata, role: "platform_auditor" } });
  if (roleError) return new Response(JSON.stringify({ error: "Invitation sent but auditor role assignment failed. Contact platform support." }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });

  const { error: rowError } = await admin.from("platform_auditor_access").upsert({
    user_id: invited.user.id, email: normalizedEmail, display_name: displayName, status: "pending"
  }, { onConflict: "user_id" });
  if (rowError) return new Response(JSON.stringify({ error: "Invitation created but approval record failed. Contact platform support." }), { status: 500, headers: { ...cors, "Content-Type": "application/json" } });

  return new Response(JSON.stringify({ ok: true, status: "pending", email: normalizedEmail }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
});
