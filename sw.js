const PUSH_URL = "https://frhtvffaxmwekxwrqkmo.supabase.co/functions/v1/send-push";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  const isTimer = d.type === "timers";
  const opts = { body: d.body || "", icon: "./icon-192.png", badge: "./icon-192.png", tag: d.tag || "fh-alert", renotify: true, requireInteraction: isTimer, vibrate: isTimer ? [400,150,400,150,400,150,400] : [180,80,180], data: { url: d.url || "./index.html", timerId: d.timerId || "" } };
  if (isTimer && d.timerId) opts.actions = [{ action: "dismiss", title: "Silence & Dismiss" }];
  e.waitUntil(self.registration.showNotification(d.title || "Family Hub", opts));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const nd = e.notification.data || {};
  if (e.action === "dismiss" && nd.timerId) {
    e.waitUntil((async () => {
      try {
        const sub = await self.registration.pushManager.getSubscription();
        if (sub && sub.endpoint) { await fetch(PUSH_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "dismiss_timer", timerId: nd.timerId, endpoint: sub.endpoint }) }); }
      } catch {}
      const list = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      list.forEach((c) => c.postMessage({ type: "fh-dismiss-timer", timerId: nd.timerId }));
    })());
    return;
  }
  const targetUrl = nd.url || "./index.html";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url && c.url.indexOf("/Family-Hub") !== -1) { c.postMessage({ type: "fh-nav", url: targetUrl }); return c.focus(); } }
    return self.clients.openWindow(targetUrl);
  }));
});