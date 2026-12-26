// sharp's two jobs for share images (the product route's opengraph-image).
//
// 1. sharePhotoDataUrl: a product photo the share-image generator can draw.
//    Product photos are WebP, or whatever else the bucket takes (AVIF, JPEG,
//    PNG), and Next.js's generator (next/og: Satori, then Resvg) doesn't
//    read them all (it refused AVIF: "Unsupported image type: image/avif",
//    tried 8 Dec 2026). So, in order: fetch the original from
//    Supabase Storage (public URL, no key); crop it to a square of `size`
//    pixels from the centre; encode a JPEG; return it as a data URL, which
//    the generator draws like any image. Storage down, a missing or corrupt
//    file, or a download over the limit each give null, and the share image
//    is drawn without a photo: a preview is never worth a failed request.
//
// 2. pngToJpeg: the generator only writes PNG, which stores a photo
//    losslessly and comes out large (783,015 B for the black forest cake);
//    the finished image is re-encoded as JPEG before it's sent.
import "server-only";
import sharp from "sharp";

/** JPEG quality for share images: no visible loss at preview sizes. */
const JPEG_QUALITY = 82;

/** Larger than any product photo we store (the bucket's limit is 1 MB). */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

export async function sharePhotoDataUrl(
  url: string,
  size: number,
  fetchPhoto: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetchPhoto(url);
    if (!response.ok) return null;
    const original = Buffer.from(await response.arrayBuffer());
    if (original.byteLength > MAX_PHOTO_BYTES) return null;
    const jpeg = await sharp(original)
      .resize(size, size, { fit: "cover" })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}

/** The generator's PNG as a JPEG (same size in pixels). Throws on bad input. */
export async function pngToJpeg(png: ArrayBuffer): Promise<Buffer> {
  return sharp(Buffer.from(png))
    .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
    .toBuffer();
}
