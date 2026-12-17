import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { orderTopic } = await import("./order-topic");

describe("orderTopic", () => {
  // The same value the database's order_topic('abc') gives
  // (supabase/tests/order_status.checks.sql, check 2): if either side
  // changes how it hashes, one of the two fails.
  it("is 'order:' and the token's sha256 in hex, like the database's", () => {
    expect(orderTopic("abc")).toBe(
      "order:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("never contains the token itself", () => {
    const token = "0123456789abcdef0123456789abcdef";
    expect(orderTopic(token)).not.toContain(token);
  });
});
