self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : "" }; }
  const isTimer = d.type === "timers";
  e.waitUntil(self.registration.showNotification(d.title || "Family Hub", { body: d.body || "", icon: "./icon-192.png", badge: "./icon-192.png", tag: d.tag || "fh-alert", renotify: true, requireInteraction: isTimer, vibrate: isTimer ? [300,120,300,120,300] : [180,80,180], data: { url: d.url || "./index.html" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = (e.notification.data && e.notification.data.url) || "./index.html";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) { if (c.url && c.url.indexOf("/Family-Hub") !== -1) { c.postMessage({ type: "fh-nav", url: targetUrl }); return c.focus(); } }
    return self.clients.openWindow(targetUrl);
  }));
});