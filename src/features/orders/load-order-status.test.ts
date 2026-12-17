import { afterEach, describe, expect, it, vi } from "vitest";
import { loadOrderStatus } from "./load-order-status";

const token = "0123456789abcdef0123456789abcdef";
const row = {
  orderId: "6dc4f3a6-a583-4a20-aad5-dd05c0c19383",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T14:57:27.685985+00:00",
  totalPaise: 13000,
  payment: "paid",
  delivery: "packed",
  updatedAt: "2026-12-11T15:02:00+00:00",
  lines: [{ name: { en: "Toor dal" }, quantity: 1 }],
};

afterEach(() => vi.restoreAllMocks());

describe("loadOrderStatus", () => {
  it("returns the order's status for a good token", async () => {
    const read = vi.fn().mockResolvedValue(row);
    const result = await loadOrderStatus(token, read);
    expect(read).toHaveBeenCalledWith(token);
    expect(result).toMatchObject({
      kind: "found",
      status: { delivery: "packed" },
    });
  });

  it("doesn't ask the database about a malformed token", async () => {
    const read = vi.fn();
    for (const bad of [undefined, "", "abc", `${token}x`, "../../etc"]) {
      expect(await loadOrderStatus(bad, read)).toEqual({ kind: "not_found" });
    }
    expect(read).not.toHaveBeenCalled();
  });

  it("is not found when no order has the token", async () => {
    expect(await loadOrderStatus(token, async () => null)).toEqual({
      kind: "not_found",
    });
  });

  it("is unavailable when the database fails, logging no token", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadOrderStatus(token, async () => {
      throw new Error("connection refused");
    });
    expect(result).toEqual({ kind: "unavailable" });
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
  });

  it("is unavailable when the answer has an unexpected shape", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await loadOrderStatus(token, async () => ({
      ...row,
      delivery: 7,
    }));
    expect(result).toEqual({ kind: "unavailable" });
    expect(log).toHaveBeenCalled();
  });
});
