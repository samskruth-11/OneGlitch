// Where product photos are served from: the public `product-images` bucket
// in Supabase Storage (migration 20261207080011). Pure functions, given the
// Supabase URL, so next.config.ts (which allows exactly this folder for
// next/image) and the components that show photos build the address the
// same way.
//
//   productImageUrl(publicEnv.NEXT_PUBLIC_SUPABASE_URL, product.image_path)
//   → https://<ref>.supabase.co/storage/v1/object/public/product-images/kesari-oven/ladi-pav-6.avif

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
 * Why (measured on the live site, 14 Dec 2026; DECISIONS "Product photos
 * straight from Storage"): Vercel's optimiser returns our AVIF originals
 * byte for byte at every width (and AVIF even to a browser that only asks
 * for WebP), so going through it only adds a hop: a cache miss took
 * 0.3–0.7 s and once 10.6 s, and each width is a separate download of the
 * same file. Straight from Storage, one URL per photo is shared by the card,
 * the quick view, the product page and the cart, so the browser downloads
 * it once. Owners' uploads are WebP or JPEG (Step 33): the optimiser can
 * resize those, so they still go through it.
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
