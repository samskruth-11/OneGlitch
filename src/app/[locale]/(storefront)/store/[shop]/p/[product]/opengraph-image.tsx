// The product's share image (Open Graph): what a chat app or social site
// shows when someone shares the product's link. Markup: ShareCard.
//
// How it's made, in order:
//   1. Next.js finds this file next to page.tsx and adds the og:image tags
//      (URL, 1200 × 630, type, alt) to the page's <head>.
//   2. With Cache Components a share image with route params is rendered on
//      request (`ƒ` in the build output; the installed guide says so), so
//      each step below is kept cheap:
//      - shop and catalogue come from the same caches as the page;
//      - the photo is fetched and converted from AVIF once and cached for
//        days (loadPhoto; a failure isn't cached, so the next request
//        tries again, and the image is drawn without the photo meanwhile);
//      - next/og draws ShareCard as a PNG, which pngToJpeg re-encodes
//        (783,015 B as PNG for the black forest cake; JPEG is a fraction);
//      - the response may be kept by the CDN for a day
//        (SHARE_IMAGE_CACHE), so repeat fetches of a shared link don't run
//        any of this. A price change can take up to a day to reach the
//        share image; chat apps keep their own copy of a preview anyway.
//   3. Colours come from tokens.css (the light theme) through the token
//      catalogue, so the image can't drift from the design system. The font
//      is Geist, which next/og ships (it reads TTF, not our WOFF2 files).
//   4. The proxy doesn't run for this URL (src/proxy.ts's matcher): the
//      og:image URL Next.js writes keeps the internal /en/ prefix, which the
//      proxy would otherwise redirect, and preview fetchers may not follow.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cacheLife } from "next/cache";
import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";
import { localize } from "@/features/catalog/catalogue";
import { findProduct } from "@/features/catalog/product";
import { productImageUrl } from "@/features/catalog/product-image";
import { getCatalogue } from "@/features/catalog/server/catalogue";
import {
  SHARE_IMAGE_SIZE,
  ShareCard,
} from "@/features/catalog/server/share-card";
import {
  pngToJpeg,
  sharePhotoDataUrl,
} from "@/features/catalog/server/share-photo";
import { getShop } from "@/features/catalog/server/shops";
import { publicEnv } from "@/lib/env/public";
import { formatPaise } from "@/lib/money";
import { resolveToken, themeVariables } from "@/styles/token-catalogue";

export const size = SHARE_IMAGE_SIZE;
export const contentType = "image/jpeg";
export const alt = "The product’s photo, with its name, price and shop";

/** A day at the CDN; a week more served stale while it refreshes. */
const SHARE_IMAGE_CACHE =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

const tokens = themeVariables(
  await readFile(join(process.cwd(), "src/styles/tokens.css"), "utf8"),
).light;
const colours = {
  background: resolveToken(tokens, "background"),
  foreground: resolveToken(tokens, "foreground"),
  muted: resolveToken(tokens, "muted"),
  mutedForeground: resolveToken(tokens, "muted-foreground"),
  brand: resolveToken(tokens, "brand"),
};

/** The converted photo, cached per URL; throws (uncached) when it fails. */
async function loadPhoto(url: string): Promise<string> {
  "use cache";
  cacheLife("days");
  const photo = await sharePhotoDataUrl(url, SHARE_IMAGE_SIZE.height);
  if (!photo) throw new Error(`No share photo for ${url}`);
  return photo;
}

export default async function ShareImage({
  params,
}: {
  params: Promise<{ locale: string; shop: string; product: string }>;
}) {
  const { locale, shop: shopSlug, product: productSlug } = await params;
  const [shop, catalogue] = await Promise.all([
    getShop(shopSlug),
    getCatalogue(shopSlug),
  ]);
  const found = catalogue && findProduct(catalogue, productSlug);
  if (!shop || !found) notFound();

  const photoUrl = productImageUrl(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    found.product.imagePath,
  );
  const photo = photoUrl ? await loadPhoto(photoUrl).catch(() => null) : null;

  const png = new ImageResponse(
    <ShareCard
      shopName={shop.name}
      name={localize(found.product.name, locale)}
      price={formatPaise(found.product.pricePaise)}
      photo={photo}
      colours={colours}
    />,
    size,
  );
  const jpeg = await pngToJpeg(await png.arrayBuffer());
  return new Response(new Uint8Array(jpeg), {
    headers: {
      "Content-Type": contentType,
      "Cache-Control": SHARE_IMAGE_CACHE,
    },
  });
}
