import type { NextConfig } from "next";

/**
 * Build identifier used to version the service worker script URL (`/sw.js?v=<id>`).
 * Inlined into the client bundle at build time, so each production build installs a
 * fresh worker with build-scoped caches. Override with MEMORA_BUILD_ID in CI if desired.
 */
const MEMORA_BUILD_ID =
  process.env.MEMORA_BUILD_ID || Date.now().toString(36);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  env: {
    NEXT_PUBLIC_MEMORA_BUILD_ID: MEMORA_BUILD_ID,
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
