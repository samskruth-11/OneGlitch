// Getting an owner's photo ready to upload, in the browser, before Storage
// sees it. The rules (types, sizes, the file's name) and the steps are pure;
// decoding and encoding pixels is passed in (`PhotoTools`): the browser's
// canvas in the app (browser-photo-tools.ts), fakes in tests.
//
// preparePhoto, in order:
//   1. The file must say it's an image type the bucket takes (AVIF, WebP,
//      JPEG, PNG), and be at most 25 MB: bigger isn't a photo worth
//      decoding on a phone.
//   2. Decode it. A file that won't decode (a renamed PDF, a broken file)
//      is "unreadable".
//   3. Always draw it again, at most 1600 px on its longest side, and
//      encode a new file: WebP, or JPEG where the browser can't make WebP
//      (Safari). Re-encoding every photo drops what cameras hide in the file
//      (location, time, phone model) and stores it the right way up.
//   4. Try a lower quality if it's still over 1 MB (the bucket's limit);
//      still too big → "too-big".
// Storage checks type and size again on upload (the bucket's limits), and
// the policy checks the folder: this is for a clear message and a fast
// upload on patchy 4G, not for security.

export const PHOTO_TYPES = [
  "image/avif",
  "image/webp",
  "image/jpeg",
  "image/png",
] as const;
export type PhotoType = (typeof PHOTO_TYPES)[number];

/** The bucket's limit (migration member_products). */
export const MAX_PHOTO_BYTES = 1024 * 1024;
/** The biggest file the browser will try to shrink. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** Longest side, in pixels: sharp on a laptop's product page, small to store. */
export const MAX_PHOTO_EDGE = 1600;

const EXTENSIONS: Record<PhotoType, string> = {
  "image/avif": "avif",
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

/** What can go wrong, each with its own message in the form. */
export type PhotoProblem =
  "type" | "too-big" | "unreadable" | "forbidden" | "unavailable";

export type PreparedPhoto = {
  blob: Blob;
  type: "image/webp" | "image/jpeg";
  width: number;
  height: number;
};

export type DecodedImage = { width: number; height: number; release(): void };

export type PhotoTools<Image extends DecodedImage> = {
  decode(file: Blob): Promise<Image>;
  /** A new file of this size and type, or null; may return another type. */
  encode(
    image: Image,
    size: { width: number; height: number },
    type: PreparedPhoto["type"],
    quality: number,
  ): Promise<Blob | null>;
};

// Best first. A browser that can't make WebP returns a PNG instead, which
// is skipped, so JPEG is tried.
const ATTEMPTS: [PreparedPhoto["type"], number][] = [
  ["image/webp", 0.85],
  ["image/webp", 0.7],
  ["image/jpeg", 0.85],
  ["image/jpeg", 0.7],
];

export function isPhotoType(type: string): type is PhotoType {
  return (PHOTO_TYPES as readonly string[]).includes(type);
}

/** The photo's size scaled down (never up) to fit within maxEdge. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge = MAX_PHOTO_EDGE,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Where the photo goes: <shop-slug>/<random id>.<ext>. A new name for every
 * upload, so a URL never changes its picture (safe to cache for a year).
 */
export function photoPath(shopSlug: string, type: PhotoType, id: string) {
  return `${shopSlug}/${id}.${EXTENSIONS[type]}`;
}

export async function preparePhoto<Image extends DecodedImage>(
  file: Blob,
  tools: PhotoTools<Image>,
): Promise<
  { ok: true; photo: PreparedPhoto } | { ok: false; problem: PhotoProblem }
> {
  if (!isPhotoType(file.type)) return { ok: false, problem: "type" };
  if (file.size > MAX_SOURCE_BYTES) return { ok: false, problem: "too-big" };

  let image: Image;
  try {
    image = await tools.decode(file);
  } catch {
    return { ok: false, problem: "unreadable" };
  }
  try {
    const size = fitWithin(image.width, image.height);
    for (const [type, quality] of ATTEMPTS) {
      const blob = await tools.encode(image, size, type, quality);
      if (!blob || blob.type !== type) continue;
      if (blob.size <= MAX_PHOTO_BYTES) {
        return { ok: true, photo: { blob, type, ...size } };
      }
    }
    return { ok: false, problem: "too-big" };
  } catch {
    return { ok: false, problem: "unreadable" };
  } finally {
    image.release();
  }
}

/**
 * A Storage upload error → the form's problem (Supabase's Storage error
 * codes, read 12 Dec 2026): 413 EntityTooLarge, InvalidMimeType, 401/403
 * (signed out, or not this shop's folder).
 */
export function uploadProblem(error: {
  status?: number;
  statusCode?: string;
  code?: string;
}): PhotoProblem {
  const status = error.status ?? Number(error.statusCode);
  if (status === 413 || error.code === "EntityTooLarge") return "too-big";
  if (status === 415 || error.code === "InvalidMimeType") return "type";
  if (status === 401 || status === 403) return "forbidden";
  return "unavailable";
}
