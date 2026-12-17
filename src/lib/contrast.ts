// WCAG 2.x colour contrast, as pure functions so they're easy to test.
// Formula: https://www.w3.org/TR/WCAG22/#dfn-contrast-ratio

/** Minimum ratio for normal-size text (WCAG AA). */
export const AA_TEXT = 4.5;
/** Minimum ratio for large text and for UI parts like focus rings (WCAG AA). */
export const AA_NON_TEXT = 3;

/** "#a4461e" → [164, 70, 30]. Only 6-digit hex, so a typo fails loudly. */
export function hexToRgb(hex: string): [number, number, number] {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new RangeError(`Not a 6-digit hex colour: ${hex}`);
  }
  const byte = (start: number) => parseInt(hex.slice(start, start + 2), 16);
  return [byte(1), byte(3), byte(5)];
}

// sRGB channel (0–255) → linear light (0–1). Screens store colour
// gamma-encoded; brightness has to be compared in linear light.
function toLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** How bright a colour looks, 0 (black) to 1 (white). Green counts most. */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Contrast between two colours, from 1 (same) to 21 (black on white). */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
