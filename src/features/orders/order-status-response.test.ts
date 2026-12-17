import { describe, expect, it } from "vitest";
import { orderStatusResponse } from "./order-status-response";
import type { OrderStatus } from "./order-status";

const status: OrderStatus = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T13:04:33+00:00",
  totalPaise: 12550,
  payment: "paid",
  delivery: "packed",
  updatedAt: "2026-12-11T13:20:00+00:00",
  lines: [{ name: { en: "Toor dal" }, quantity: 1 }],
};

describe("orderStatusResponse", () => {
  it("answers 200 with the status as JSON, never cached", async () => {
    const response = orderStatusResponse({ kind: "found", status });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual(status);
  });

  it("answers 404 for an unknown or malformed token", async () => {
    const response = orderStatusResponse({ kind: "not_found" });
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ error: "not_found" });
  });

  it("answers 503 when the database can't be read, so the page keeps its status", async () => {
    const response = orderStatusResponse({ kind: "unavailable" });
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
  });

  it("tells search engines to keep it out of their index", () => {
    const response = orderStatusResponse({ kind: "found", status });
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
  });
});
