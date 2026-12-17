"use client";

// Listening for a shop's private "changed" signal over Supabase Realtime
// (migration 20261212113000_shop_signal sends it). Private: Realtime lets
// the browser join only if the signed-in user is a member of the shop (the
// policy on realtime.messages). So the client first hands Realtime the
// user's access token (setAuth, as Supabase's Broadcast docs show), then
// joins with `private: true`.
//
// onConnection(true) on every successful join, including a rejoin after the
// connection dropped; false on a refused join, an error, a timeout or a
// close. The hook asks the database again on each join to catch up.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/browser";

export type ShopChannelHandlers = {
  onChanged: () => void;
  onConnection: (connected: boolean) => void;
};

/** Subscribes; returns the function that unsubscribes. */
export type SubscribeToShop = (
  topic: string,
  handlers: ShopChannelHandlers,
) => () => void;

export const subscribeToShop: SubscribeToShop = (
  topic,
  { onChanged, onConnection },
) => {
  const supabase = createClient();
  let channel: RealtimeChannel | null = null;
  let closed = false;

  async function join() {
    await supabase.realtime.setAuth();
    // supabase.channel(topic) hands back an existing channel of the same
    // topic, and a removed one lingers until the server confirms the leave.
    // After a quick unmount and remount (Back, then Forward) that would be
    // a closing channel whose subscribe never answers: "Connecting…"
    // forever. So finish leaving any old one first.
    const old = supabase
      .getChannels()
      .find((c) => c.topic === `realtime:${topic}`);
    if (old) await supabase.removeChannel(old);
    // The board may have gone away while this was happening.
    if (closed) return;
    channel = supabase
      .channel(topic, { config: { private: true } })
      .on("broadcast", { event: "changed" }, () => onChanged())
      .subscribe((status) => onConnection(status === "SUBSCRIBED"));
  }

  // Any failure (the token, the old channel) → offline: the board then
  // asks every 30 s instead.
  join().catch(() => onConnection(false));

  return () => {
    closed = true;
    if (channel) void supabase.removeChannel(channel);
  };
};
