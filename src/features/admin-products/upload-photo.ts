// Uploading a prepared photo straight from the browser to Supabase Storage,
// as the signed-in owner (the browser client reads the session cookies).
// Storage decides, not this code: the insert-only policy (their shop's
// folder, an image extension) and the bucket's limits (1 MB, image types),
// migration member_products. Kept apart from PhotoField so stories and
// tests pass a fake upload and never reach the network.
//
// cacheControl: every upload has a new name (photoPath), so its URL never
// changes picture and browsers and CDNs may keep it for a year.
// upsert: false: nobody may overwrite a file (no update policy anyway).
import { PRODUCT_IMAGES_BUCKET } from "@/features/catalog/product-image";
import { createClient } from "@/lib/supabase/browser";
import {
  type PhotoProblem,
  type PreparedPhoto,
  uploadProblem,
} from "./product-photo";

export type UploadResult = { ok: true } | { ok: false; problem: PhotoProblem };

const ONE_YEAR_SECONDS = "31536000";

export async function uploadPhoto(
  path: string,
  photo: PreparedPhoto,
): Promise<UploadResult> {
  try {
    const { error } = await createClient()
      .storage.from(PRODUCT_IMAGES_BUCKET)
      .upload(path, photo.blob, {
        contentType: photo.type,
        cacheControl: ONE_YEAR_SECONDS,
        upsert: false,
      });
    if (!error) return { ok: true };
    // The status only: never the path or the owner's details.
    console.error(`photo upload: failed (${error.status ?? "no status"})`);
    return { ok: false, problem: uploadProblem(error) };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}
