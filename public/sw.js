const SW_VERSION = "homegym-sw-v4";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== SW_VERSION).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// Minimal pass-through fetch handler to enable PWA installability without
// caching API routes, Supabase sessions, or checkout requests.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/auth/") ||
    url.pathname.startsWith("/admin/")
  ) {
    return;
  }

  // Only lightly serve network-first for same-origin requests
  if (event.request.mode === "navigate") {
    event.respondWith(fetch(event.request));
  }
});
