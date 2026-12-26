// Where product photos are served from: the public `product-images` bucket
// in Supabase Storage (migration 20261207080011). Pure functions, given the
// Supabase URL, so next.config.ts (which allows exactly this folder for
// next/image) and the components that show photos build the address the
// same way.
//
//   productImageUrl(publicEnv.NEXT_PUBLIC_SUPABASE_URL, product.image_path)
//   → https://<ref>.supabase.co/storage/v1/object/public/product-images/kesari-oven/ladi-pav-6.webp

export const PRODUCT_IMAGES_BUCKET = "product-images";

/** The bucket's public folder, ending in "/". */
export function productImagesBaseUrl(supabaseUrl: string): string {
  const { origin } = new URL(supabaseUrl);
  return `${origin}/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/`;
}

/**
 * Should next/image show this photo as it is (`unoptimized`), straight from
 * Storage's CDN, instead of through /_next/image? True for AVIF files.
 *
 * Why (measured on the live site, 14 Dec 2026): Vercel's optimiser returns
 * AVIF originals byte for byte at every width (and AVIF even to a browser
 * that only asks for WebP), so going through it only adds a hop.
 *
 * No product has an AVIF photo today: the shops' photos are WebP since
 * 25 Dec 2026, because the optimiser does shrink those (DECISIONS), and
 * owners' uploads are re-encoded as WebP or JPEG in the browser. The bucket
 * still accepts AVIF, so this stays for one that arrives another way.
 */
export function photoServedAsIs(src: string | null): boolean {
  if (!src) return false;
  try {
    // The base only lets a path on our own site ("/photos/a.avif") be read
    // too; a full URL ignores it.
    const { pathname } = new URL(src, "http://localhost");
    return pathname.toLowerCase().endsWith(".avif");
  } catch {
    return false;
  }
}

/**
 * The photo's public URL, or null when the product has no usable photo (the
 * card then shows its name on a plain tile).
 *
 * Paths come from the database, and owners will upload their own files in
 * Step 33, so a path is checked before it becomes a URL: an empty, "." or
 * ".." segment means null (URLs resolve ".." and would leave the bucket),
 * and every other segment is percent-encoded ("?" and "#" stay part of the
 * file name instead of starting a query or a fragment).
 */
export function productImageUrl(
  supabaseUrl: string,
  imagePath: string | null,
): string | null {
  if (!imagePath) return null;
  const segments = imagePath.split("/");
  if (segments.some((s) => s === "" || s === "." || s === "..")) return null;
  return (
    productImagesBaseUrl(supabaseUrl) +
    segments.map(encodeURIComponent).join("/")
  );
}
