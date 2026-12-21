import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return respond({ error: "Method not allowed" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authorization = req.headers.get("Authorization");
  if (!url || !serviceKey || !anonKey || !authorization) return respond({ error: "Server configuration or authorization missing" }, 500);

  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: callerData, error: callerError } = await caller.auth.getUser();
  if (callerError || callerData.user?.app_metadata?.role !== "admin") return respond({ error: "Only the platform administrator may create the auditor account" }, 403);

  const body = await req.json().catch(() => ({}));
  const displayName = typeof body.display_name === "string" ? body.display_name.trim().slice(0, 120) : "محمد صادق الوهيب";
  const username = typeof body.username === "string" ? body.username.trim().replace(/\s+/g, " ") : "";
  const usernameKey = username.toLowerCase().replace(/\s+/g, ".");
  if (!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(usernameKey)) return respond({ error: "Use 3-40 English letters, numbers, dots, underscores or hyphens" }, 400);

  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const authEmail = usernameKey + "@alwan-kanary.invalid";
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const randomBytes = new Uint8Array(24);
  crypto.getRandomValues(randomBytes);
  const temporaryPassword = Array.from(randomBytes, value => alphabet[value % alphabet.length]).join("");

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: authEmail,
    password: temporaryPassword,
    email_confirm: true,
    user_metadata: { display_name: displayName, login_username: username },
    app_metadata: { role: "platform_auditor" },
  });
  if (createError || !created.user) return respond({ error: createError?.message || "Account creation failed" }, 400);

  const { error: rowError } = await admin.from("platform_auditor_access").insert({
    user_id: created.user.id,
    username,
    display_name: displayName,
    status: "pending",
  });
  if (rowError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return respond({ error: "Account creation was rolled back because its approval record could not be saved." }, 500);
  }

  return respond({ ok: true, status: "pending", username, temporary_password: temporaryPassword });
});
