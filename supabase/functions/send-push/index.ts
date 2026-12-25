import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const cleanKey = (v: string | undefined) => (v || "").replace(/\s+/g, "").trim();

const PEOPLE: Record<string, string> = {
  M: "Mom",
  D: "Dad",
  J: "Joseph",
  G: "Gino",
  A: "Ana",
};

function getActorProfileId(type: string, rec: Record<string, unknown>): string {
  if (type === "todo_lists" && rec?.created_by_profile_id) return String(rec.created_by_profile_id);
  if (type === "notes" && rec?.author_profile_id) return String(rec.author_profile_id);
  if ((type === "reactions" || type === "wishlists") && rec?.profile_id) return String(rec.profile_id);
  return "";
}

async function getProfileName(
  supabase: ReturnType<typeof createClient>,
  profileId: unknown,
): Promise<string> {
  if (!profileId) return "Someone";
  const { data: prof } = await supabase
    .from("profiles")
    .select("name")
    .eq("id", String(profileId))
    .maybeSingle();
  return prof?.name ? String(prof.name) : "Someone";
}

async function buildNotification(
  supabase: ReturnType<typeof createClient>,
  type: string,
  rec: Record<string, unknown>,
) {
  const baseUrl = "https://costeon.github.io/Family-Hub/";

  if (type === "todo_lists") {
    const who = await getProfileName(supabase, rec?.created_by_profile_id);
    const title = String(rec?.title || "").trim();
    return {
      prefCol: "notify_notes",
      title: "Family Hub \u00b7 New To-Do List",
      body: title ? `${who} created a new To-Do list: ${title}` : `${who} created a new To-Do list`,
      tag: `fh-todolist-${rec?.id ?? Date.now()}`,
      url: baseUrl + "#notes",
      urgency: "normal" as const,
    };
  }

  if (type === "notes") {
    const isTodo = rec?.color === "sky";
    return {
      prefCol: "notify_notes",
      title: isTodo ? "Family Hub \u00b7 New To-Do" : "Family Hub \u00b7 Notice Board",
      body: String(rec?.text || "New household notice posted"),
      tag: `fh-note-${rec?.id ?? Date.now()}`,
      url: baseUrl + "#notes",
      urgency: "normal" as const,
    };
  }

  if (type === "groceries") {
    return {
      prefCol: "notify_groceries",
      title: "Family Hub \u00b7 Running Low",
      body: `Added: ${String(rec?.item || "New item")}`,
      tag: "fh-groceries",
      url: baseUrl + "#groceries",
      urgency: "normal" as const,
    };
  }

  if (type === "pets") {
    const rawSlot = String(rec?.meal_slot || "Meal");
    const slot = rawSlot.charAt(0).toUpperCase() + rawSlot.slice(1);
    const rawBy = String(rec?.fed_by || "Someone");
    const who = PEOPLE[rawBy] || rawBy;
    return {
      prefCol: "notify_pets",
      title: "Family Hub \u00b7 Pet Center",
      body: `${who} fed the pets (${slot})`,
      tag: `fh-pet-${rec?.meal_slot ?? "fed"}`,
      url: baseUrl + "#pets",
      urgency: "normal" as const,
    };
  }

  if (type === "timers") {
    const n = Number(rec?.notify_count || 1);
    const label = String(rec?.title || "Kitchen Timer");
    return {
      prefCol: "notify_timers",
      title: "Timer Done!",
      body: n > 1 ? `${label} is finished! (Alert ${n}/6)` : `${label} is finished!`,
      tag: `fh-timer-${rec?.id ?? Date.now()}`,
      url: baseUrl + "#timers",
      urgency: "high" as const,
    };
  }

  if (type === "reactions") {
    const who = await getProfileName(supabase, rec?.profile_id);
    let snippet = "";
    if (rec?.item_id && (!rec?.item_type || rec.item_type === "note")) {
      const { data: note } = await supabase
        .from("notes")
        .select("text")
        .eq("id", String(rec.item_id))
        .maybeSingle();
      if (note?.text) {
        const clean = String(note.text).trim();
        snippet = clean.length > 50 ? clean.slice(0, 47) + "..." : clean;
      }
    }
    const emoji = String(rec?.emoji || "\u{1F44D}");
    return {
      prefCol: "notify_reactions",
      title: "Family Hub \u00b7 Notice Reaction",
      body: snippet ? `${who} reacted ${emoji} to "${snippet}"` : `${who} reacted ${emoji} to a notice`,
      tag: `fh-react-${rec?.item_id ?? Date.now()}`,
      url: baseUrl + "#notes",
      urgency: "normal" as const,
    };
  }

  if (type === "wishlists") {
    const who = await getProfileName(supabase, rec?.profile_id);
    const kind = String(rec?.kind || "custom").toLowerCase();
    const title = String(rec?.title || "").trim();
    let msgBody = title ? `${who} started a wish list: ${title}` : `${who} started a new wish list`;
    if (kind === "christmas") msgBody = `${who} started a Christmas list`;
    else if (kind === "birthday") msgBody = `${who} started a Birthday list`;
    return {
      prefCol: "notify_wishlists",
      title: "Family Hub \u00b7 Wish Lists",
      body: msgBody,
      tag: `fh-wishlist-${rec?.id ?? Date.now()}`,
      url: baseUrl,
      urgency: "normal" as const,
    };
  }

  return {
    prefCol: "",
    title: "Family Hub Alerts Active",
    body: "Push notifications are working on this device!",
    tag: "fh-test",
    url: baseUrl,
    urgency: "high" as const,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const pubKey = cleanKey(Deno.env.get("VAPID_PUBLIC_KEY"));
    const privKey = cleanKey(Deno.env.get("VAPID_PRIVATE_KEY"));
    const webhookSecret = (Deno.env.get("WEBHOOK_SECRET") || "").trim();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

    if (!pubKey || !privKey || !supabaseUrl || !serviceKey) {
      return new Response(JSON.stringify({ error: "Missing required secrets" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    webpush.setVapidDetails("mailto:alerts@costeon.com", pubKey, privKey);
    const supabase = createClient(supabaseUrl, serviceKey);

    const body = await req.json().catch(() => ({}));
    const type = String(body?.type || "");
    const record = (body?.record && typeof body.record === "object") ? body.record : {};

    const isDismiss = type === "dismiss_timer"
      && typeof body?.timerId === "string" && body.timerId.length > 0
      && typeof body?.endpoint === "string" && body.endpoint.length > 10;
    if (isDismiss) {
      const { error: delErr } = await supabase
        .from("kitchen_timers")
        .delete()
        .eq("id", body.timerId)
        .eq("push_endpoint", body.endpoint);
      if (delErr) throw delErr;
      return new Response(JSON.stringify({ ok: true, dismissed: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isTest = type === "test" && typeof body?.endpoint === "string" && body.endpoint.length > 10;
    if (!isTest) {
      const provided = (req.headers.get("x-webhook-secret") || "").trim();
      if (!webhookSecret || provided !== webhookSecret) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (type === "wishlists" && String(record?.visibility || "household") === "private") {
      return new Response(JSON.stringify({ ok: true, sent: 0, skipped: "private_wishlist" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const msg = await buildNotification(supabase, type, record);
    let query = supabase.from("push_subscriptions").select("id, endpoint, p256dh, auth, profile_id");
    if (isTest) {
      query = query.eq("endpoint", body.endpoint);
    } else if (type === "timers") {
      const targetEp = typeof record?.push_endpoint === "string" ? record.push_endpoint.trim() : "";
      if (!targetEp) {
        return new Response(JSON.stringify({ ok: true, sent: 0, skipped: "no_target_endpoint" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      query = query.eq("endpoint", targetEp).eq("notify_timers", true);
    } else {
      if (msg.prefCol) query = query.eq(msg.prefCol, true);
      if (typeof record?.household_id === "string" && record.household_id.trim()) {
        query = query.eq("household_id", record.household_id.trim());
      }
    }

    const { data: subs, error } = await query;
    if (error) throw error;

    const actorProfileId = isTest ? "" : getActorProfileId(type, record);
    const targetSubs = (subs || []).filter((sub) => {
      if (actorProfileId && sub.profile_id && String(sub.profile_id) === actorProfileId) {
        return false;
      }
      return true;
    });

    const payload = JSON.stringify({
      title: msg.title,
      body: msg.body,
      tag: msg.tag,
      url: msg.url,
      type,
      timerId: type === "timers" ? String(record?.id || "") : "",
    });

    const staleIds: string[] = [];
    let sent = 0;

    await Promise.all(
      targetSubs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payload,
            { TTL: type === "timers" ? 300 : 3600, urgency: msg.urgency },
          );
          sent++;
        } catch (err: unknown) {
          const e = err as { statusCode?: number; body?: string };
          const code = e?.statusCode;
          const errBody = String(e?.body || "");
          if (
            code === 404 ||
            code === 410 ||
            code === 401 ||
            code === 403 ||
            (code === 400 && errBody.includes("VapidPkHashMismatch"))
          ) {
            staleIds.push(sub.id);
          } else {
            console.error("Push failed for", sub.id, err);
          }
        }
      }),
    );

    if (staleIds.length) {
      await supabase.from("push_subscriptions").delete().in("id", staleIds);
    }

    return new Response(JSON.stringify({ ok: true, sent, cleaned: staleIds.length }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error(err);
    const errMsg = err instanceof Error ? err.message : JSON.stringify(err);
    return new Response(JSON.stringify({ error: errMsg }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
