/* Dalolx service worker — 09_DASHBOARD_UI_SPEC.md §5.
 *
 * What it does:
 *   - Caches immutable static assets (/_next/static/**, /icons/**) cache-first
 *     for fast repeat loads.
 *   - When a page navigation fails because the network is down, shows a clear
 *     "you're offline" page instead of the browser's error screen.
 *   - Never activates a new version behind the user's back: an updated worker
 *     waits until the page asks it to take over (SKIP_WAITING), which the app
 *     only sends when the user clicks "Refresh" on the update banner.
 *
 * What it deliberately does NOT do (the spec's hard rule + the app's own
 * security headers):
 *   - It never caches HTML documents, RSC payloads, /api/** responses, or
 *     anything else that can carry project, financial or message data.
 *     Authenticated routes are served `Cache-Control: private, no-store`
 *     (middleware.ts); caching them here would override that and could
 *     surface one user's data to the next person on a shared device after
 *     logout. Offline therefore means "no data", never "stale data".
 *   - It never touches non-GET requests or cross-origin requests.
 *
 * Bump VERSION to force old caches to be dropped on the next activation.
 */
const VERSION = "v1";
const STATIC_CACHE = `dalolx-static-${VERSION}`;

const STATIC_PREFIXES = ["/_next/static/", "/icons/"];

function isCacheableStatic(url) {
  return STATIC_PREFIXES.some((p) => url.pathname.startsWith(p));
}

// Built here (not a routed page) so it works with zero network and carries no
// dependency on cached app HTML/JS. It is a synthetic response, so it has no
// CSP header of its own — acceptable for a static page with no scripts.
function offlineResponse() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>You're offline — Dalolx</title>
<style>
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B0E17;color:#F4F7FC;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
  main{max-width:360px}
  h1{font-size:22px;margin:0 0 8px}
  p{margin:0 0 20px;color:#AAB4CC;line-height:1.5}
  a{display:inline-block;padding:10px 18px;border-radius:8px;background:#5CE3FC;color:#0B0E17;font-weight:600;text-decoration:none}
</style></head><body><main>
<h1>You're offline</h1>
<p>Dalolx can't load your projects, payments or messages without a connection. Nothing has been lost — reconnect and try again.</p>
<a href="">Try again</a>
</main></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

self.addEventListener("install", () => {
  // Intentionally no skipWaiting(): see the header comment.
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("dalolx-") && k !== STATIC_CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: always go to the network (fresh, private, per-user).
  // Only when the network itself fails do we show the offline page.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => offlineResponse()));
    return;
  }

  if (isCacheableStatic(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        // Only cache clean, complete, same-origin successes.
        if (response.ok && response.status === 200 && response.type === "basic") {
          cache.put(request, response.clone());
        }
        return response;
      })()
    );
  }
  // Everything else (API, RSC, data) falls through to the network untouched.
});
