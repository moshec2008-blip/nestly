const CACHE_VERSION = "nestly-offline-v7";
let manualOffline = false;
const APP_SHELL = [
  "/",
  "/offline",
  "/manifest.webmanifest",
  "/favicon.ico",
  "/icon-192.png?v=2",
  "/icon-512.png?v=2",
  "/apple-touch-icon.png?v=2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("nestly-offline-") && key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SET_OFFLINE_MODE") {
    manualOffline = Boolean(event.data.offline);
  }
  if (event.data?.type === "ASK_STALE") {
    const at = staleServed.get(String(event.data.path || ""));
    event.source?.postMessage({ type: "STALE_PAGE", stale: Boolean(at && Date.now() - at < 120000) });
  }
});

function canCache(response) {
  return response && response.ok && (response.type === "basic" || response.type === "default");
}

// Pages served from the cache because the server answered with an error (so the page can say it may be old).
const staleServed = new Map();

function serverErrorPage() {
  const html = `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nestly · תקלה זמנית</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f2e8;color:#1f2340;font-family:system-ui,-apple-system,"Segoe UI",Heebo,sans-serif}main{max-width:380px;margin:24px;padding:28px 24px;border-radius:28px;background:#fff;text-align:center;box-shadow:0 20px 55px rgba(33,43,63,.12)}h1{font-size:22px;margin:0 0 8px}p{margin:0 0 18px;line-height:1.6;color:#4b5563}button{min-height:48px;padding:0 28px;border:0;border-radius:16px;background:#1f2340;color:#fff;font:inherit;font-weight:700;cursor:pointer}</style></head>
<body><main role="alert"><h1>הייתה תקלה זמנית</h1><p>זה לא קשור אליך, והמידע שלך שמור. אפשר לנסות שוב בעוד רגע.</p><button type="button" onclick="location.reload()">נסו שוב</button></main></body></html>`;
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

async function networkFirst(request) {
  const cache = await caches.open(CACHE_VERSION);

  if (manualOffline) {
    return (await cache.match(request)) || (await cache.match("/offline"));
  }

  try {
    const response = await fetch(request);
    if (canCache(response)) {
      await cache.put(request, response.clone());
      staleServed.delete(new URL(request.url).pathname);
      return response;
    }
    // A temporary server error: show the saved copy (marked as possibly old) or a friendly page.
    if (response.status >= 500) {
      const saved = await cache.match(request);
      if (saved) {
        staleServed.set(new URL(request.url).pathname, Date.now());
        return saved;
      }
      return serverErrorPage();
    }
    return response;
  } catch {
    return (await cache.match(request)) || (await cache.match("/offline"));
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (canCache(response)) {
    const cache = await caches.open(CACHE_VERSION);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/login")
  ) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request));
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/_next/image") ||
    request.destination === "style" ||
    request.destination === "script" ||
    request.destination === "font" ||
    request.destination === "image"
  ) {
    event.respondWith(cacheFirst(request));
  }
});

// ---- Phone notifications (reminders) ---------------------------------------
self.addEventListener("push", (event) => {
  let payload = { title: "Nestly", body: "", url: "/" };
  try {
    payload = { ...payload, ...event.data.json() };
  } catch (error) {
    payload.body = event.data ? event.data.text() : "";
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icon-192.png?v=2",
      badge: "/icon-192.png?v=2",
      tag: payload.tag,
      dir: "rtl",
      lang: "he",
      data: { url: payload.url || "/" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const client of windows) {
        if ("focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
