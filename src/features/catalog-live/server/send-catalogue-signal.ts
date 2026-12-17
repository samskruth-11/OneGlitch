import "server-only";

// Telling a shop's open pages "the catalogue changed": an empty "changed"
// Broadcast on the private topic catalogue:<slug>, sent through Realtime's
// HTTP API (channel.httpSend, no websocket to open and close per request).
// The secret key is what makes the send allowed: the topic's policy lets
// everyone listen and nobody else send (migration
// 20261214120000_catalogue_signal).
//
// Called by the catalogue webhook route from after(), through
// signalAfterExpiry: Next.js starts a route's tag expiry when the handler
// returns but doesn't wait for it, and after() callbacks start as soon as
// the response closes, so the two run side by side (read in Next 16.5:
// app-route/module.js resolvePendingRevalidations, after-context.js
// runCallbacksOnClose). Waiting EXPIRY_GRACE_MS first gives the expiry time
// to land before any page is told to re-read. One HTTP call per shop, all
// at once; at most 100 shops per webhook call.
// What can go wrong: Realtime is down or slow (5 s timeout) → that shop's
// signal is lost and logged (the slug only: nothing personal). Open pages
// then show the change on their next load or rejoin, as before this
// feature. Never throws, so a failed signal can't fail the webhook.
import { createAdminClient } from "@/lib/supabase/admin";
import { CATALOGUE_CHANGED_EVENT, catalogueTopic } from "../catalogue-topic";

export const SEND_TIMEOUT_MS = 5000;
/**
 * How long after the response the signal waits for the tag expiry to land.
 * The expiry is a write to the cache's tag store (milliseconds normally);
 * the browser waits another 1–2.5 s on top (use-live-catalogue.ts).
 */
export const EXPIRY_GRACE_MS = 1000;

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

/** For after(): wait for the expiry to land, then signal the shops. */
export async function signalAfterExpiry(
  shops: readonly string[],
  { wait = sleep, send = sendCatalogueSignal } = {},
): Promise<void> {
  await wait(EXPIRY_GRACE_MS);
  await send(shops);
}

/** Sends one empty "changed" on a private topic; rejects on failure. */
export type SendSignal = (topic: string) => Promise<void>;

/** The real sender: one admin client for the whole batch. */
export function realtimeSender(): SendSignal {
  const supabase = createAdminClient();
  return async (topic) => {
    const channel = supabase.channel(topic, { config: { private: true } });
    try {
      await channel.httpSend(
        CATALOGUE_CHANGED_EVENT,
        {},
        { timeout: SEND_TIMEOUT_MS },
      );
    } finally {
      await supabase.removeChannel(channel);
    }
  };
}

/** Signals each shop; resolves with the slugs that were and weren't sent. */
export async function sendCatalogueSignal(
  shops: readonly string[],
  makeSender: () => SendSignal = realtimeSender,
): Promise<{ sent: string[]; failed: string[] }> {
  let send: SendSignal;
  try {
    send = makeSender();
  } catch (error) {
    // E.g. the secret key isn't configured: no signal, nothing else breaks.
    const reason = error instanceof Error ? error.message : "unknown";
    console.error(`Catalogue signal not sent: ${reason}`);
    return { sent: [], failed: [...shops] };
  }
  // async, so a bad slug (catalogueTopic throws) fails only its own shop.
  const results = await Promise.allSettled(
    shops.map(async (shop) => send(catalogueTopic(shop))),
  );
  const sent: string[] = [];
  const failed: string[] = [];
  results.forEach((result, i) => {
    const shop = shops[i]!;
    if (result.status === "fulfilled") {
      sent.push(shop);
      return;
    }
    failed.push(shop);
    const reason =
      result.reason instanceof Error ? result.reason.message : "unknown";
    console.error(`Catalogue signal not sent for ${shop}: ${reason}`);
  });
  return { sent, failed };
}
