"use client";

// Listening for an order's "changed" signal over Supabase Realtime
// (migration 20261211153000_order_status sends it). A public Broadcast
// channel: shoppers don't sign in, and the message carries nothing, so
// there's nothing on it to protect (DECISIONS 2026-12-11).
//
// onConnection(true) on every successful join, including a rejoin after the
// connection dropped (the client reconnects by itself); false on an error,
// a timeout or a close. The hook fetches the status again on each join, to
// catch up on anything missed while it wasn't listening.
import { createClient } from "@/lib/supabase/browser";

export type OrderChannelHandlers = {
  onChanged: () => void;
  onConnection: (connected: boolean) => void;
};

/** Subscribes; returns the function that unsubscribes. */
export type SubscribeToOrder = (
  topic: string,
  handlers: OrderChannelHandlers,
) => () => void;

export const subscribeToOrder: SubscribeToOrder = (
  topic,
  { onChanged, onConnection },
) => {
  const supabase = createClient();
  const channel = supabase
    .channel(topic, { config: { private: false } })
    .on("broadcast", { event: "changed" }, () => onChanged())
    .subscribe((status) => onConnection(status === "SUBSCRIBED"));
  return () => {
    void supabase.removeChannel(channel);
  };
};
