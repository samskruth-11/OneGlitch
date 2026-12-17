// Uploads the product photos from design/photos/ (kept on the PC, not in
// Git) to the `product-images` Storage bucket, at <shop-slug>/<product-slug>.avif.
//
//   npm run images:upload
//
// What it does, in order:
//   1. Reads every product's slug and its shop's slug with the publishable
//      key (the catalogue is public). The secret key can't read tables: this
//      project gives service_role no table grants yet, by design.
//   2. Matches each photo file (<product-slug>.avif) to its product, and
//      stops with a list if a photo has no product or a product no photo.
//   3. Uploads each one with the secret key (Storage lets only service_role
//      write to this bucket). `upsert` replaces a file of the same name, so
//      running it again after regenerating a photo is safe.
//
// Keys come from .env.local through Node's --env-file; nothing is printed
// but file names. Runs on the PC only (nowhere else has the secret key).
import { readdir, readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../src/lib/supabase/database.types";

const PHOTOS_DIR = "design/photos";
const BUCKET = "product-images";
// A day: a regenerated photo shows within a day without a cache purge.
const CACHE_SECONDS = "86400";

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

const files = (await readdir(PHOTOS_DIR)).filter((f) => f.endsWith(".avif"));
const photoSlugs = new Set(files.map((f) => f.replace(/\.avif$/, "")));
const productSlugs = new Set(products.map((p) => p.slug));

const noProduct = [...photoSlugs].filter((s) => !productSlugs.has(s));
const noPhoto = [...productSlugs].filter((s) => !photoSlugs.has(s));
if (noProduct.length || noPhoto.length) {
  throw new Error(
    `Photos and products don't match.\n  Photos with no product: ${noProduct.join(", ") || "none"}\n  Products with no photo: ${noPhoto.join(", ") || "none"}`,
  );
}

for (const product of products) {
  const path = `${product.shops.slug}/${product.slug}.avif`;
  const body = await readFile(`${PHOTOS_DIR}/${product.slug}.avif`);
  const { error: uploadError } = await adminClient.storage
    .from(BUCKET)
    .upload(path, body, {
      contentType: "image/avif",
      cacheControl: CACHE_SECONDS,
      upsert: true,
    });
  if (uploadError) {
    throw new Error(`Couldn't upload ${path}: ${uploadError.message}`);
  }
  console.log(`uploaded ${BUCKET}/${path}`);
}
console.log(`${products.length} photos uploaded.`);
