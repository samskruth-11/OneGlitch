import "server-only";

// The Realtime topic an order's page listens on: "order:" and the sha256 of
// the order's view_token in hex. The database's order_topic() computes the
// same value for its "changed" signal (migration 20261211153000_order_status);
// a test on each side pins it to the same known hash.
//
// A hash, not the token: Realtime keeps database messages, topic included,
// for 72 hours, and the token is the key to the order's page. The server
// works the topic out and hands it to the page, so the browser never needs
// to hash anything.
import { createHash } from "node:crypto";

export function orderTopic(viewToken: string): string {
  return `order:${createHash("sha256").update(viewToken).digest("hex")}`;
}
