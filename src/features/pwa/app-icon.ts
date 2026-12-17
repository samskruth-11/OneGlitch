// The app's icons, as SVG built by pure functions; scripts/make-pwa-icons.mts
// renders them to the PNG files the manifest and iPhones use. No imports, so
// that script can run this file with plain Node.
//
// The look: the shop glyph the storefront already uses (Lucide "Store") in
// the brand colour's light text on the brand colour (tokens.css). There's no
// logo yet (supabase/functions/_shared/site.ts); when there is, it replaces
// the glyph here and the script runs again.
//
// Three shapes:
//   any      a rounded square on a clear background: install dialogs, the
//            desktop, tabs.
//   maskable full bleed, the glyph inside the middle 80% circle: Android
//            crops it to its own shape (circle, squircle…) and anything
//            outside that circle may be cut off (the W3C "safe zone").
//   apple    full bleed, no transparency: iOS rounds the corners itself and
//            turns clear pixels black.

export type IconShape = "any" | "maskable" | "apple";

export type AppIcon = { file: string; size: number; shape: IconShape };

/** Every icon file, where it's served from, and its size in pixels. */
export const APP_ICONS: readonly AppIcon[] = [
  { file: "public/icons/icon-192.png", size: 192, shape: "any" },
  { file: "public/icons/icon-512.png", size: 512, shape: "any" },
  { file: "public/icons/maskable-512.png", size: 512, shape: "maskable" },
  // Next.js's file convention: it adds <link rel="apple-touch-icon">.
  { file: "src/app/apple-icon.png", size: 180, shape: "apple" },
];

/** The glyph's box: side and offset from the top-left, in pixels. */
export function glyphBox(size: number, shape: IconShape) {
  // Maskable: a square of side s fits the safe circle (radius 0.4 × size)
  // while its half-diagonal s/√2 ≤ 0.4 × size, so s ≤ 0.566 × size; 0.5
  // leaves a margin.
  const side = Math.round(size * (shape === "maskable" ? 0.5 : 0.58));
  return { side, offset: Math.round((size - side) / 2) };
}

/**
 * The whole icon as SVG: a background square (rounded for "any") with the
 * glyph's own SVG markup, already sized and placed with glyphBox, on top.
 */
export function appIconSvg({
  size,
  shape,
  background,
  glyph,
}: {
  size: number;
  shape: IconShape;
  background: string;
  glyph: string;
}): string {
  const radius = shape === "any" ? Math.round(size * 0.22) : 0;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${radius}" fill="${background}"/>`,
    glyph,
    `</svg>`,
  ].join("");
}
