/* Memora service worker — application shell availability only.
 *
 * Dexie/IndexedDB remains the single source of truth for journal data. This worker
 * never stores entries, attachments, sync mutations, or API responses. It only keeps the
 * static app shell (prerendered HTML, RSC payloads, JS/CSS/font chunks, icons) available
 * so the installed app can launch and route offline.
 *
 * Versioning: the page registers `/sw.js?v=<buildId>`. Every production build produces a
 * new script URL, so the browser installs a new worker with fresh, build-scoped caches.
 * Old caches are deleted only after the new worker activates; IndexedDB is never touched.
 */

const SW_VERSION =
  new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE_PREFIX = "memora-";
const STATIC_CACHE = `${CACHE_PREFIX}static-${SW_VERSION}`;
const PAGE_CACHE = `${CACHE_PREFIX}pages-${SW_VERSION}`;
const RSC_CACHE = `${CACHE_PREFIX}rsc-${SW_VERSION}`;

const PRECACHE_ROUTES = [
  "/dashboard",
  "/journal",
  "/journal/new",
  "/journal/__shell__",
  "/calendar",
  "/search",
  "/shared",
  "/settings",
  "/login",
];

const PRECACHE_PUBLIC_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/favicon.ico",
];

/** Paths that must always go to the network and never be cached. */
function isNeverCachePath(pathname) {
  return (
    pathname.startsWith("/api/") || // auth, sync, cloudinary signing, private data
    pathname.startsWith("/invitations/") || // URLs carry one-time invitation tokens
    pathname === "/sw.js" ||
    pathname.includes("webpack-hmr") ||
    pathname.startsWith("/__nextjs")
  );
}

function isStaticAssetPath(pathname) {
  return (
    pathname.startsWith("/_next/static/") || // immutable hashed JS/CSS/fonts
    pathname.startsWith("/images/") ||
    pathname.startsWith("/icons/") ||
    pathname === "/favicon.ico"
  );
}

/** Only cache successful, same-origin, non-redirected responses. */
function isCacheableResponse(response) {
  if (!response || !response.ok || response.redirected) return false;
  if (response.type !== "basic") return false;
  const cacheControl = response.headers.get("Cache-Control") || "";
  if (/\b(no-store|private)\b/i.test(cacheControl)) return false;
  return true;
}

function extractStaticAssetUrls(html) {
  const matches = html.match(/\/_next\/static\/[^"'\s<>\\]+/g) || [];
  return Array.from(new Set(matches));
}

function isJournalDetailPath(pathname) {
  return (
    pathname.startsWith("/journal/") &&
    pathname !== "/journal/new" &&
    pathname !== "/journal/__shell__"
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const [pageCache, staticCache, rscCache] = await Promise.all([
        caches.open(PAGE_CACHE),
        caches.open(STATIC_CACHE),
        caches.open(RSC_CACHE),
      ]);
      const assetUrls = new Set();

      await Promise.allSettled(
        PRECACHE_ROUTES.map(async (route) => {
          const response = await fetch(route, {
            credentials: "same-origin",
            cache: "no-store",
          });
          if (isCacheableResponse(response)) {
            await pageCache.put(route, response.clone());
            const html = await response.text();
            for (const assetUrl of extractStaticAssetUrls(html)) {
              assetUrls.add(assetUrl);
            }
          }

          // Next.js App Router RSC payload for offline soft navigation
          const rscResponse = await fetch(route, {
            credentials: "same-origin",
            cache: "no-store",
            headers: { RSC: "1" },
          });
          if (isCacheableResponse(rscResponse)) {
            await rscCache.put(route, rscResponse.clone());
          }
        })
      );

      await Promise.allSettled(
        [...assetUrls, ...PRECACHE_PUBLIC_ASSETS].map(async (assetUrl) => {
          const res = await fetch(assetUrl, { credentials: "same-origin" });
          if (isCacheableResponse(res)) {
            await staticCache.put(assetUrl, res);
          }
        })
      );

      // First install: take control immediately (nothing to interrupt).
      // Updates: wait in "installed" state until the user chooses to apply the update
      // via a SKIP_WAITING message, so an active journal editing session is never
      // swapped out from under the user.
      if (!self.registration.active) {
        await self.skipWaiting();
      }
    })()
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([STATIC_CACHE, PAGE_CACHE, RSC_CACHE]);
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Only remove Memora's own obsolete Cache Storage entries. IndexedDB (Dexie journal
      // data, sync queue, attachment Blobs) is never touched by the service worker.
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && !validCaches.has(key))
          .map((key) => caches.delete(key))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isNeverCachePath(url.pathname)) return;

  // Web app manifest: network-first so branding updates apply, cached fallback offline
  if (url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (isCacheableResponse(response)) {
            cache.put(url.pathname, response.clone());
          }
          return response;
        } catch {
          return (await cache.match(url.pathname)) || Response.error();
        }
      })
    );
    return;
  }

  // Immutable hashed Next.js chunks, fonts, and public images/icons: cache-first
  if (isStaticAssetPath(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request, { ignoreSearch: false });
        if (cached) return cached;
        const response = await fetch(request);
        if (isCacheableResponse(response)) {
          cache.put(request, response.clone());
        }
        return response;
      })
    );
    return;
  }

  // Next.js App Router RSC payload requests: network-first with cached fallback
  const isRscRequest =
    request.headers.get("RSC") === "1" || url.searchParams.has("_rsc");

  if (isRscRequest) {
    event.respondWith(
      caches.open(RSC_CACHE).then(async (cache) => {
        try {
          const response = await fetch(request);
          if (isCacheableResponse(response)) {
            cache.put(url.pathname, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(url.pathname);
          // Uncached dynamic routes (e.g. /journal/<uuid>) fall back to a document
          // navigation, which is served from the offline shell below.
          return cached || Response.error();
        }
      })
    );
    return;
  }

  // HTML document navigations: network-first with offline app-shell fallback
  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(PAGE_CACHE).then(async (cache) => {
        const isDetail = isJournalDetailPath(url.pathname);
        const fallbackKey = isDetail ? "/journal/__shell__" : url.pathname;
        try {
          const response = await fetch(request);
          // Keep /journal/__shell__ as the generic detail shell; refresh exact static routes
          if (!isDetail && isCacheableResponse(response)) {
            cache.put(url.pathname, response.clone());
          }
          return response;
        } catch {
          const cached =
            (await cache.match(fallbackKey)) ||
            (await cache.match("/dashboard"));
          if (cached) {
            // Re-wrap so the browser keeps the requested URL (e.g. /journal/<uuid>)
            return new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers: cached.headers,
            });
          }
          return new Response(
            "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'><title>Memora · Offline</title><body style='font-family:system-ui;background:#F6F4EE;color:#252A26;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center'><div><h1 style='font-weight:500'>You're offline</h1><p>Open Memora once while online so it can be prepared for offline use.</p></div>",
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          );
        }
      })
    );
  }
});
