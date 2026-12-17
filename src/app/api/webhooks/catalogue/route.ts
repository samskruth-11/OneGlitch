// POST /api/webhooks/catalogue: our database calls this after a product or
// category changes. The steps and checks are in
// src/features/catalog/server/catalogue-webhook.ts; this file only connects
// them to Next.js (the request, the secret, revalidateTag, after).
//
// Outside [locale] on purpose: it's not a page, and src/proxy.ts skips /api.
//
// The order matters: an open page that refreshes before the tag has expired
// gets the old cached catalogue back. revalidateTag() inside a route only
// *queues* the expiry; Next.js starts applying it when the handler returns
// but doesn't wait for it, and after() callbacks start as soon as the
// response closes, so the two run side by side (read in Next 16.5's
// app-route/module.js and after/after-context.js). So the signal is sent
// from after() and only after a grace period (signalAfterExpiry, 1 s), and
// the browser waits 1–2.5 s more before it refreshes (use-live-catalogue.ts).
// On Vercel, after() keeps the function alive until the signal is sent.
import { after } from "next/server";
import { revalidateTag } from "next/cache";
import { handleCatalogueWebhook } from "@/features/catalog/server/catalogue-webhook";
import { signalAfterExpiry } from "@/features/catalog-live/server/send-catalogue-signal";
import { catalogueWebhookSecret } from "@/lib/env/catalogue-webhook";

export async function POST(request: Request) {
  return handleCatalogueWebhook(request, {
    secret: catalogueWebhookSecret(),
    // expire: 0: the next request waits for fresh data rather than being
    // served the old catalogue while it refreshes (the installed docs'
    // advice for webhooks).
    expireTag: (tag) => revalidateTag(tag, { expire: 0 }),
    signalChanged: (shops) => after(() => signalAfterExpiry(shops)),
  });
}
