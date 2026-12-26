// Uploads the product photos from design/photos/ (kept on the PC, not in
// Git) to the `product-images` Storage bucket, at <shop-slug>/<product-slug>.webp.
//
//   npm run images:upload                  every photo
//   npm run images:upload -- ladi-pav-6    only these products' photos
//
// WebP, not AVIF: Vercel's image optimiser returns AVIF files unchanged, at
// full size (DECISIONS 2026-12-25).
//
// What it does, in order:
//   1. Reads every product's slug and its shop's slug with the publishable
//      key (the catalogue is public). The secret key can't read tables: this
//      project gives service_role no table grants yet, by design.
//   2. Matches each photo file (<product-slug>.webp) to its product, and
//      stops with a list if a photo has no product or a product no photo.
//   3. Uploads each one with the secret key (Storage lets only service_role
//      write to this bucket). A file that's already there is left alone, so
//      running it again is safe, and an address never changes its picture:
//      that's what lets every cache keep it for a year. A new picture needs
//      a new name; the owner's product form gives it one.
//
// Keys come from .env.local through Node's --env-file; nothing is printed
// but file names. Runs on the PC only (nowhere else has the secret key).
import { readdir, readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

const PHOTOS_DIR = "design/photos";
const BUCKET = "product-images";
const EXTENSION = ".webp";
// A year, like the owners' uploads (upload-photo.ts). It also keeps Vercel
// from making the small sizes again every day (a monthly allowance).
const CACHE_SECONDS = "31536000";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing (expected in .env.local)`);
  return value;
}

const url = requireEnv("NEXT_PUBLIC_SUPABASE_URL");
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const publicClient = createClient<Database>(
  url,
  requireEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
  noSession,
);
const adminClient = createClient<Database>(
  url,
  requireEnv("SUPABASE_SECRET_KEY"),
  noSession,
);

const { data: products, error } = await publicClient
  .from("products")
  .select("slug, shops!inner(slug)")
  .order("slug");
if (error) throw new Error(`Couldn't read products: ${error.message}`);

const files = (await readdir(PHOTOS_DIR)).filter((f) => f.endsWith(EXTENSION));
const photoSlugs = new Set(files.map((f) => f.slice(0, -EXTENSION.length)));
const productSlugs = new Set(products.map((p) => p.slug));

const noProduct = [...photoSlugs].filter((s) => !productSlugs.has(s));
const noPhoto = [...productSlugs].filter((s) => !photoSlugs.has(s));
if (noProduct.length || noPhoto.length) {
  throw new Error(
    `Photos and products don't match.\n  Photos with no product: ${noProduct.join(", ") || "none"}\n  Products with no photo: ${noPhoto.join(", ") || "none"}`,
  );
}

const wanted = process.argv.slice(2);
const unknown = wanted.filter((slug) => !productSlugs.has(slug));
if (unknown.length) throw new Error(`No such product: ${unknown.join(", ")}`);
const chosen = wanted.length
  ? products.filter((product) => wanted.includes(product.slug))
  : products;

let uploaded = 0;
for (const product of chosen) {
  const path = `${product.shops.slug}/${product.slug}${EXTENSION}`;
  const body = await readFile(`${PHOTOS_DIR}/${product.slug}${EXTENSION}`);
  const { error: uploadError } = await adminClient.storage
    .from(BUCKET)
    .upload(path, body, {
      contentType: "image/webp",
      cacheControl: CACHE_SECONDS,
      upsert: false,
    });
  if (uploadError && "statusCode" in uploadError) {
    // Storage answers 409 when a file of that name exists.
    if (String(uploadError.statusCode) === "409") {
      console.log(`already there: ${BUCKET}/${path}`);
      continue;
    }
  }
  if (uploadError) {
    throw new Error(`Couldn't upload ${path}: ${uploadError.message}`);
  }
  uploaded += 1;
  console.log(`uploaded ${BUCKET}/${path}`);
}
console.log(`${uploaded} of ${chosen.length} photos uploaded.`);
