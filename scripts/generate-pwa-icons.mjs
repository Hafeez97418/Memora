// Generates Memora PWA icons from the existing MemoraBrand notebook glyph.
// Usage: bun scripts/generate-pwa-icons.mjs
import { mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const EVERGREEN = "#315B4C";
const CREAM = "#F6F4EE";
const OUT_DIR = path.join(process.cwd(), "public", "icons");

// Same notebook glyph paths as components/layout/MemoraBrand.tsx (20x20 viewBox)
const GLYPH = `
  <path d="M4.5 3.5H13.5C14.6046 3.5 15.5 4.39543 15.5 5.5V16.5H6C4.89543 16.5 4 15.6046 4 14.5V4C4 3.72386 4.22386 3.5 4.5 3.5Z" stroke="${CREAM}" stroke-width="1.5" stroke-linejoin="round" fill="none"/>
  <path d="M7 3.5V16.5" stroke="${CREAM}" stroke-width="1.5"/>
  <path d="M10 7.5H13" stroke="${CREAM}" stroke-width="1.4" stroke-linecap="round"/>
  <path d="M10 10.5H12.25" stroke="${CREAM}" stroke-width="1.4" stroke-linecap="round"/>
`;

/**
 * @param {number} size output pixel size
 * @param {{ maskable: boolean }} opts maskable icons are full-bleed with the glyph inside the 80% safe zone
 */
function iconSvg(size, { maskable }) {
  const glyphScale = maskable ? 0.5 : 0.62; // fraction of canvas occupied by glyph
  const glyphPx = size * glyphScale;
  const offset = (size - glyphPx) / 2;
  const radius = maskable ? 0 : size * 0.22;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="${EVERGREEN}"/>
  <g transform="translate(${offset} ${offset}) scale(${glyphPx / 20})">${GLYPH}</g>
</svg>`;
}

const targets = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "icon-maskable-192.png", size: 192, maskable: true },
  { file: "icon-maskable-512.png", size: 512, maskable: true },
  // iOS applies its own rounding, so use the full-bleed variant
  { file: "apple-touch-icon.png", size: 180, maskable: true },
];

await mkdir(OUT_DIR, { recursive: true });
for (const t of targets) {
  await sharp(Buffer.from(iconSvg(t.size, t)))
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT_DIR, t.file));
  console.log(`✓ public/icons/${t.file}`);
}
