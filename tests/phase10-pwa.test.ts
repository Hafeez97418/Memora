import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import manifest, {
  MEMORA_BACKGROUND_COLOR,
  MEMORA_THEME_COLOR,
} from "@/app/manifest";
import {
  getInstallPlatform,
  hasDeferredInstallPrompt,
  type PwaState,
} from "@/lib/pwa/pwa-store";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function makeState(overrides: Partial<PwaState> = {}): PwaState {
  return {
    hydrated: true,
    isStandalone: false,
    installedThisSession: false,
    canPromptInstall: false,
    isIOS: false,
    isPrompting: false,
    lastOutcome: null,
    updateAvailable: false,
    isApplyingUpdate: false,
    ...overrides,
  };
}

describe("Phase 10 — T41 Web App Manifest & Icons", () => {
  test("manifest contains required Memora branding, display, scope, start_url, and valid PNG icons", () => {
    const data = manifest();

    assert.equal(data.name, "Memora");
    assert.equal(data.short_name, "Memora");
    assert.equal(
      data.description,
      "Private, offline-first journaling application."
    );
    assert.equal(data.display, "standalone");
    assert.equal(data.orientation, "any");
    assert.equal(data.scope, "/");
    assert.ok(
      typeof data.start_url === "string" && data.start_url.startsWith("/dashboard"),
      `Unexpected start_url: ${data.start_url}`
    );
    assert.equal(data.theme_color, MEMORA_THEME_COLOR);
    assert.equal(data.background_color, MEMORA_BACKGROUND_COLOR);

    const icons = data.icons ?? [];
    assert.ok(icons.length >= 4, "Expected standard and maskable 192/512 icons");

    const has192 = icons.some(
      (icon) => icon.sizes === "192x192" && icon.purpose === "any"
    );
    const has512 = icons.some(
      (icon) => icon.sizes === "512x512" && icon.purpose === "any"
    );
    const hasMaskable = icons.some((icon) => icon.purpose === "maskable");

    assert.equal(has192, true, "Missing 192x192 PNG icon");
    assert.equal(has512, true, "Missing 512x512 PNG icon");
    assert.equal(hasMaskable, true, "Missing maskable PNG icon");

    for (const icon of icons) {
      assert.equal(icon.type, "image/png");
      const diskPath = path.join(process.cwd(), "public", icon.src.replace(/^\//, ""));
      assert.equal(existsSync(diskPath), true, `Icon missing on disk: ${diskPath}`);
      const bytes = readFileSync(diskPath);
      assert.ok(
        bytes.subarray(0, 8).equals(PNG_MAGIC),
        `Icon is not a valid PNG: ${icon.src}`
      );
    }

    const appleTouchPath = path.join(
      process.cwd(),
      "public",
      "icons",
      "apple-touch-icon.png"
    );
    assert.equal(existsSync(appleTouchPath), true);
    assert.ok(readFileSync(appleTouchPath).subarray(0, 8).equals(PNG_MAGIC));
  });
});

describe("Phase 10 — PWA Platform Classification & Service Worker Safety", () => {
  test("classifies installed, native, ios, and unsupported/manual browser states cleanly", () => {
    assert.equal(hasDeferredInstallPrompt(), false);

    assert.equal(
      getInstallPlatform(makeState({ isStandalone: true, canPromptInstall: true })),
      "installed"
    );
    assert.equal(
      getInstallPlatform(makeState({ installedThisSession: true, isIOS: true })),
      "installed"
    );
    assert.equal(
      getInstallPlatform(makeState({ canPromptInstall: true })),
      "native"
    );
    assert.equal(
      getInstallPlatform(makeState({ isIOS: true, canPromptInstall: false })),
      "ios"
    );
    assert.equal(
      getInstallPlatform(makeState({ isIOS: false, canPromptInstall: false })),
      "manual"
    );
  });

  test("service worker uses versioned caches, waits on updates, and never caches private APIs or IndexedDB", () => {
    const swSource = readFileSync(
      path.join(process.cwd(), "public", "sw.js"),
      "utf8"
    );

    assert.ok(swSource.includes("SKIP_WAITING"), "SW must support controlled SKIP_WAITING");
    assert.ok(
      swSource.includes('pathname.startsWith("/api/")'),
      "SW must bypass /api/ endpoints"
    );
    assert.ok(
      swSource.includes('pathname.startsWith("/invitations/")'),
      "SW must bypass tokenized /invitations/ URLs"
    );
    assert.ok(
      swSource.includes("no-store|private"),
      "SW must refuse caching private/no-store responses"
    );
    assert.equal(
      /\bindexedDB\b/i.test(swSource.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")),
      false,
      "SW executable code must never touch IndexedDB"
    );
  });
});
