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
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";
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
  const supabase = createClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;

  async function join() {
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
    channel = supabase
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: CATALOGUE_CHANGED_EVENT }, () => onChanged())
      .subscribe((status) => onConnection(status === "SUBSCRIBED"));
  }

  // Any failure here → not connected; the page still works, just not live.
  join().catch(() => onConnection(false));

  return () => {
    closed = true;
    if (channel) void supabase.removeChannel(channel);
  };
};
