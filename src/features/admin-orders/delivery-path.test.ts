import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DELIVERY_MOVES,
  type DeliveryStatus,
  canCancel,
  isOpen,
  nextStep,
} from "./delivery-path";

/** The path as the database enforces it, read from the migration. */
function movesInMigration(): Record<string, string[]> {
  const sql = readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20261212110000_member_orders.sql",
    ),
    "utf8",
  );
  const moves: Record<string, string[]> = {};
  for (const [, from, list] of sql.matchAll(
    /when '(\w+)' then array\[([^\]]*)\]/g,
  )) {
    moves[from!] = [...list!.matchAll(/'(\w+)'/g)].map((m) => m[1]!);
  }
  return moves;
}

describe("DELIVERY_MOVES", () => {
  it("is exactly the path the database enforces", () => {
    const sql = movesInMigration();
    const app = Object.fromEntries(
      Object.entries(DELIVERY_MOVES).filter(([, to]) => to.length > 0),
    );
    expect(sql).toEqual(app);
  });
});

describe("nextStep / canCancel / isOpen", () => {
  it("nextStep is the forward move in DELIVERY_MOVES", () => {
    for (const [status, moves] of Object.entries(DELIVERY_MOVES)) {
      const forward = moves.filter((m) => m !== "cancelled");
      expect(forward).toEqual(
        nextStep(status as DeliveryStatus)
          ? [nextStep(status as DeliveryStatus)]
          : [],
      );
    }
  });

  it.each<[DeliveryStatus, DeliveryStatus | null, boolean, boolean]>([
    ["placed", "confirmed", true, true],
    ["confirmed", "packed", true, true],
    ["packed", "out_for_delivery", true, true],
    ["out_for_delivery", "delivered", true, true],
    ["delivered", null, false, false],
    ["cancelled", null, false, false],
  ])("%s → next %s, cancel %s, open %s", (status, next, cancel, open) => {
    expect(nextStep(status)).toBe(next);
    expect(canCancel(status)).toBe(cancel);
    expect(isOpen(status)).toBe(open);
  });
});
