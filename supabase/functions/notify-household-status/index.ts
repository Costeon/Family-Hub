import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const VAPID_PUBLIC_KEY = (Deno.env.get("VAPID_PUBLIC_KEY") || "").trim().replace(/^["']|["']$/g, "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const VAPID_PRIVATE_KEY = (Deno.env.get("VAPID_PRIVATE_KEY") || "").trim().replace(/^["']|["']$/g, "").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const VAPID_SUBJECT = Deno.env.get("VAPID_SUBJECT") || "mailto:admin@costeon.com";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const jsonRes = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
      return jsonRes({ ok: false, error: "Missing VAPID secrets" }, 500);
    }
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

    const payload = await req.json();
    const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

    // 1. Handle "Send Test Alert" from the Device Alerts modal
    if (payload?.type === "test") {
      let query = supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth");
      if (payload.endpoint) query = query.eq("endpoint", payload.endpoint);
      const { data: subs, error } = await query;
      if (error) throw error;
      if (!subs || subs.length === 0) {
        return jsonRes({ ok: true, sent: 0 });
      }

      const message = JSON.stringify({
        title: "Family Hub",
        body: "Test alert working!",
        url: "/",
      });

      let sent = 0;
      for (const sub of subs) {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          message
        );
        sent++;
      }
      return jsonRes({ ok: true, sent });
    }

    // 2. Handle household_status database webhook
    const record = payload?.record;
    if (!record?.person || !record?.status) {
      return jsonRes({ ok: true, skipped: "missing record", sent: 0 });
    }

    const { data: subs, error } = await supabase
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth");
    if (error) throw error;

    const message = JSON.stringify({
      title: "Family Hub",
      body: `${record.person} is now ${record.status}`,
      url: "/",
    });

    const results = await Promise.allSettled(
      (subs || []).map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            message
          );
          return { id: sub.id, sent: true };
        } catch (err: any) {
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await supabase.from("push_subscriptions").delete().eq("id", sub.id);
          }
          throw err;
        }
      })
    );

    const sent = results.filter((r) => r.status === "fulfilled").length;
    return jsonRes({ ok: true, sent, attempted: results.length });
  } catch (err: any) {
    return jsonRes({ ok: false, error: `${err?.message || String(err)} [status ${err?.statusCode || "?"}: ${err?.body || ""}]` }, 500);
  }
});
