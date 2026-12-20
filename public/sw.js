// Renamed when cached icons or the manifest change, so devices drop the old copies.
const shellCache = "grove-offline-shell-2";
const workerCache = "grove-reminder-access";
const accessPath = "/__grove_worker_access";
const root = new URL("/", self.location.origin).href;
const icon = "/icon-192.png";
const validToken = (token) => typeof token === "string" && /^[A-Za-z0-9_.-]{20,1500}$/.test(token);
const asset = (url) => url.origin === self.location.origin &&
  (/^\/_next\/static\//.test(url.pathname) || [icon, "/favicon.svg", "/manifest.webmanifest"].includes(url.pathname));

self.addEventListener("install", (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", (event) => event.waitUntil((async () => {
  for (const name of await caches.keys())
    if (name.startsWith("grove-offline-shell") && name !== shellCache) await caches.delete(name);
  await self.clients.claim();
})()));

async function cacheShell(resources) {
  const cache = await caches.open(shellCache);
  const response = await fetch(root, { cache: "reload", credentials: "omit" });
  if (!response.ok || response.redirected || !response.headers.get("Content-Type")?.includes("text/html")) return;
  const html = await response.clone().text();
  const files = new Set([...resources, ...Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), (match) => match[1])]);
  const allowed = [...files].filter((file) => typeof file === "string" && URL.canParse(file, root))
    .map((file) => new URL(file, root)).filter(asset).slice(0, 75);
  const results = await Promise.allSettled(allowed.map(async (url) => {
    if (!await cache.match(url.href)) await cache.add(url.href);
  }));
  if (results.every((result) => result.status === "fulfilled")) await cache.put(root, response);
}

self.addEventListener("message", (event) => {
  if (!event.source?.url || new URL(event.source.url).origin !== self.location.origin) return;
  const message = event.data;
  if (message?.action === "cache-shell" && Array.isArray(message.resources))
    event.waitUntil(cacheShell(message.resources.slice(0, 75)).catch(() => {}));
  if (message?.action === "notification-access" && (message.token === null || validToken(message.token))) {
    event.waitUntil(caches.open(workerCache).then((cache) =>
      message.token === null ? cache.delete(accessPath) : cache.put(accessPath, new Response(message.token)),
    ));
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && url.pathname === "/") {
    event.respondWith(fetch(request).catch(async () =>
      await (await caches.open(shellCache)).match(root) || Response.error(),
    ));
  } else if (asset(url)) {
    event.respondWith(caches.open(shellCache).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        try { await cache.put(request, response.clone()); } catch {}
      }
      return response;
    }));
  }
});

async function reminderAction(action, target = {}) {
  const cache = await caches.open(workerCache);
  const token = await (await cache.match(accessPath))?.text();
  const subscription = await self.registration.pushManager.getSubscription();
  if (!validToken(token) || !subscription) return null;
  return fetch("/api/reminders/check-in", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: JSON.stringify({ ...target, action, endpoint: subscription.endpoint }),
    cache: "no-store",
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const target = event.notification.data?.target;
    if (target && ["done", "snooze"].includes(event.action)) {
      const response = await reminderAction(event.action, target).catch(() => null);
      if (response?.ok) return;
    }
    await self.clients.openWindow("/?view=chat");
  })());
});

self.addEventListener("push", (event) => {
  event.waitUntil((async () => {
    const response = await reminderAction("target").catch(() => null);
    const target = response?.status === 200 ? await response.json().catch(() => null) : null;
    await self.registration.showNotification("Steps reminder", {
      body: target
        ? target.title + " is due."
        : "Open Steps to view your check-ins.",
      icon,
      tag: "grove-due",
      renotify: true,
      silent: false,
      vibrate: [120, 95, 120, 160, 250],
      ...(target ? {
        data: { target: { receipt: target.receipt, stamp: target.stamp } },
        actions: [{ action: "done", title: "Done" }, { action: "snooze", title: "Snooze 15 min" }],
      } : {}),
    });
  })());
});
