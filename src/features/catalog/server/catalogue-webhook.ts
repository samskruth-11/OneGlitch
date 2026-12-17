// The catalogue webhook: our database calls it after a product or category
// changes, and it expires those shops' cached catalogues.
//
// What happens, in order:
//   1. A product or category row changes; when the transaction commits, the
//      database sends one POST listing the shops whose rows changed
//      ({"shops": ["kesari-oven"]}), signed with the shared secret
//      (migration catalogue_webhook; lib/webhooks/signature.ts).
//   2. No secret configured here → 503: nothing can be checked, so nothing
//      is done (and the database doesn't retry; cacheLife is the fallback).
//   3. Too big, unsigned, stale or wrongly signed → 401 (or 413), nothing
//      done. Anyone can reach the URL; only the database can sign.
//   4. Body checked with Zod (slugs in the slug format, at most 100).
//   5. Each shop's tag expires at once ({ expire: 0 }): the next visitor
//      waits for fresh data instead of seeing the old price once more.
//   6. Only then, the shops are handed to `signalChanged`, which tells
//      their open pages to refresh (feature catalog-live; the route sends
//      it from after(), a grace period after the response, because
//      Next.js applies the expiry alongside, not before, after()).
//
// Idempotent by nature: expiring a tag twice has the same effect as once,
// and a second signal only refreshes open pages once more, so a repeated
// delivery is harmless and needs no record of past events.
// What can go wrong: a lost request (the database sends once) leaves the old
// catalogue until cacheLife("days") runs out or the next change. A lost
// signal leaves open pages as they are until their next load.
import "server-only";
import { z } from "zod";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignature,
} from "@/lib/webhooks/signature";
import { slugSchema } from "../slug";
import { catalogueTag } from "./catalogue";

/** A real body is ~50 bytes per shop; anything near this is not ours. */
export const MAX_BODY_BYTES = 8 * 1024;

const bodySchema = z.object({
  shops: z.array(slugSchema).min(1).max(100),
});

type Dependencies = {
  /** The shared secret, or undefined when it isn't configured. */
  secret: string | undefined;
  /** Expires one cache tag (next/cache's revalidateTag in the route). */
  expireTag: (tag: string) => void;
  /** Called once with the expired shops, after every tag has expired. */
  signalChanged: (shops: string[]) => void;
  nowSeconds?: number;
};

export async function handleCatalogueWebhook(
  request: Request,
  { secret, expireTag, signalChanged, nowSeconds }: Dependencies,
): Promise<Response> {
  if (!secret) {
    console.error("Catalogue webhook: CATALOGUE_WEBHOOK_SECRET is not set");
    return Response.json({ error: "not configured" }, { status: 503 });
  }

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) {
    return Response.json({ error: "too large" }, { status: 413 });
  }
  const body = await request.text();
  if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
    return Response.json({ error: "too large" }, { status: 413 });
  }

  const check = verifySignature({
    secret,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    signature: request.headers.get(SIGNATURE_HEADER),
    body,
    nowSeconds,
  });
  if (check !== "ok") {
    // The reason is logged for us, not told to the caller.
    console.warn(`Catalogue webhook refused: ${check}`);
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return Response.json({ error: "invalid body" }, { status: 400 });
  }

  const shops = [...new Set(parsed.data.shops)];
  for (const shop of shops) expireTag(catalogueTag(shop));
  signalChanged(shops);
  return Response.json({ expired: shops });
}
