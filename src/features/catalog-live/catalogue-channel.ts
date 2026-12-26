"use client";

// Listening for a shop's "the catalogue changed" signal over Supabase
// Realtime Broadcast (sent by our server after it expires the shop's cached
// catalogue: server/send-catalogue-signal.ts).
//
// Private, though anyone may listen: the database policy (migration
// 20261214120000_catalogue_signal) lets every visitor, signed in or not,
// *join* a 'catalogue:' topic, and nobody *send* on one. Only our server,
// with the secret key, can. On a public channel any visitor could send
// "changed" and make every open shop page reload at once.
//
// onConnection(true) on every successful join, including a rejoin after the
// connection dropped (the client reconnects by itself); false on a refused
// join, an error, a timeout or a close. The hook refreshes the page on each
// rejoin, to catch up on anything missed while it wasn't listening.
//
// The Supabase client (about 70 KB compressed) is fetched on demand, after
// the page has loaded: a shopper waits for the photos, not for this. A
// change made between the page's rendering and the join is missed until the
// next signal or rejoin, a second or two longer than when the client came
// with the page; the checkout re-checks stock and prices on the server.
import { pageSettled } from "@/lib/page-settled";
import { CATALOGUE_CHANGED_EVENT } from "./catalogue-topic";

export type CatalogueChannelHandlers = {
  onChanged: () => void;
  onConnection: (connected: boolean) => void;
};

/** Subscribes; returns the function that unsubscribes. */
export type SubscribeToCatalogue = (
  topic: string,
  handlers: CatalogueChannelHandlers,
) => () => void;

export const subscribeToCatalogue: SubscribeToCatalogue = (
  topic,
  { onChanged, onConnection },
) => {
  let leave: (() => void) | null = null;
  let closed = false;

  async function join() {
    await pageSettled();
    if (!navigator.onLine) {
      // The client can't be fetched now, and a failed import isn't tried
      // again. "Not connected" makes the later join count as a catch-up.
      onConnection(false);
      await backOnline();
    }
    if (closed) return;
    const { createClient } = await import("@/lib/supabase/browser");
    const supabase = createClient();
    // A private join is checked against the caller's token: the signed-in
    // owner's, or the publishable key's anon role for everyone else.
    await supabase.realtime.setAuth();
    // supabase.channel(topic) hands back an existing channel of the same
    // topic, and a removed one lingers until the server confirms the leave;
    // after a quick unmount and remount its subscribe would never answer.
    // So finish leaving any old one first (as shop-channel.ts does).
    const old = supabase
      .getChannels()
      .find((c) => c.topic === `realtime:${topic}`);
    if (old) await supabase.removeChannel(old);
    if (closed) return;
    const channel = supabase
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: CATALOGUE_CHANGED_EVENT }, () => onChanged())
      .subscribe((status) => onConnection(status === "SUBSCRIBED"));
    leave = () => void supabase.removeChannel(channel);
  }

  // Any failure here → not connected; the page still works, just not live.
  join().catch(() => onConnection(false));

  return () => {
    closed = true;
    leave?.();
  };
};

function backOnline(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener("online", () => resolve(), { once: true });
  });
}
