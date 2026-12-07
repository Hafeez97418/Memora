import type { MetadataRoute } from "next";

/** Memora evergreen accent (`--accent-primary`) and cream app background (`--bg-app`). */
export const MEMORA_THEME_COLOR = "#315B4C";
export const MEMORA_BACKGROUND_COLOR = "#F6F4EE";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Memora",
    short_name: "Memora",
    description: "Private, offline-first journaling application.",
    start_url: "/dashboard?source=pwa",
    scope: "/",
    display: "standalone",
    orientation: "any",
    theme_color: MEMORA_THEME_COLOR,
    background_color: MEMORA_BACKGROUND_COLOR,
    categories: ["lifestyle", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
