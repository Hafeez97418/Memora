const STATIC_CACHE = "memora-static-v3";
const PAGE_CACHE = "memora-pages-v3";
const RSC_CACHE = "memora-rsc-v3";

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

function extractStaticAssetUrls(html) {
  const matches = html.match(/\/_next\/static\/[^"'\s<>\\]+/g) || [];
  return Array.from(new Set(matches));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pageCache = await caches.open(PAGE_CACHE);
      const staticCache = await caches.open(STATIC_CACHE);
      const rscCache = await caches.open(RSC_CACHE);
      const assetUrls = new Set();

      await Promise.allSettled(
        PRECACHE_ROUTES.map(async (route) => {
          const response = await fetch(route, { credentials: "same-origin" });
          if (response.ok) {
            await pageCache.put(route, response.clone());
            const html = await response.text();
            for (const assetUrl of extractStaticAssetUrls(html)) {
              assetUrls.add(assetUrl);
            }
          }

          // Also precache the Next.js RSC payload for seamless offline soft navigation
          const rscResponse = await fetch(route, {
            credentials: "same-origin",
            headers: { RSC: "1" },
          });
          if (rscResponse.ok) {
            await rscCache.put(route, rscResponse.clone());
          }
        })
      );

      await Promise.allSettled(
        Array.from(assetUrls).map(async (assetUrl) => {
          const existing = await staticCache.match(assetUrl);
          if (existing) return;
          const res = await fetch(assetUrl, { credentials: "same-origin" });
          if (res.ok) {
            await staticCache.put(assetUrl, res);
          }
        })
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener("activate", (event) => {
  const validCaches = new Set([STATIC_CACHE, PAGE_CACHE, RSC_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !validCaches.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isJournalDetailPath(pathname) {
  return (
    pathname.startsWith("/journal/") &&
    pathname !== "/journal/new" &&
    pathname !== "/journal/__shell__"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never interfere with dev HMR or API endpoints
  if (
    url.pathname.startsWith("/api/") ||
    url.pathname.includes("webpack-hmr") ||
    url.pathname.startsWith("/__nextjs")
  ) {
    return;
  }

  // Immutable Next.js static chunks and local public assets: cache-first
  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/images/") ||
    url.pathname === "/favicon.ico"
  ) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) {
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
        const isDetail = isJournalDetailPath(url.pathname);
        try {
          const response = await fetch(request);
          if (response.ok) {
            cache.put(url.pathname, response.clone());
          }
          return response;
        } catch {
          const cached = await cache.match(url.pathname);
          if (cached) return cached;
          // For uncached dynamic /journal/<uuid> soft navigations while offline,
          // let Next.js fall back to document navigation which serves the offline shell
          // while preserving the exact /journal/<uuid> URL.
          if (isDetail) {
            return Response.error();
          }
          return Response.error();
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
          // Preserve /journal/__shell__ untouched; update exact non-detail routes
          if (response.ok && !isDetail) {
            cache.put(url.pathname, response.clone());
          }
          return response;
        } catch {
          const cached =
            (await cache.match(fallbackKey)) ||
            (await cache.match("/dashboard"));
          if (cached) {
            // Re-wrap response so browser keeps the requested /journal/<uuid> URL
            return new Response(cached.body, {
              status: cached.status,
              statusText: cached.statusText,
              headers: cached.headers,
            });
          }
          return new Response("Offline", { status: 503 });
        }
      })
    );
  }
});
