import { describe, expect, it, vi } from "vitest";
import { outboxDatabase, toClaimed } from "./outbox-db";

const row = {
  id: "0b7c2f4e-0000-4000-8000-000000000001",
  kind: "receipt",
  claim_id: "0b7c2f4e-0000-4000-8000-000000000002",
  attempts: 1,
  payload: { to: "a@example.test" },
};

describe("outboxDatabase", () => {
  it("claims through claim_emails, narrowed to one order when asked", async () => {
    const rpc = vi.fn(async () => ({ data: [row], error: null }));
    const db = outboxDatabase(rpc);

    await expect(
      db.claim(1, { razorpayOrderId: "order_Fake1", kind: "receipt" }),
    ).resolves.toEqual([
      {
        id: row.id,
        kind: "receipt",
        claimId: row.claim_id,
        attempts: 1,
        payload: row.payload,
      },
    ]);
    expect(rpc).toHaveBeenCalledWith("claim_emails", {
      max_count: 1,
      for_razorpay_order: "order_Fake1",
      only_kind: "receipt",
    });

    await db.claim(10);
    expect(rpc).toHaveBeenLastCalledWith("claim_emails", {
      max_count: 10,
      for_razorpay_order: null,
      only_kind: null,
    });
  });

  it("finishes with the claim id, so a stale sender changes nothing", async () => {
    const rpc = vi.fn(async () => ({ data: "sent", error: null }));
    const [email] = toClaimed([row]);
    await outboxDatabase(rpc).finish(email!, "sent", undefined, "re_1");
    expect(rpc).toHaveBeenCalledWith("finish_email", {
      outbox_id: row.id,
      claim: row.claim_id,
      outcome: "sent",
      error_code: null,
      sent_id: "re_1",
    });
  });

  it("throws on a database error, with its code only", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "42501" } }));
    await expect(outboxDatabase(rpc).claim(10)).rejects.toThrow(
      "claim_emails failed (42501)",
    );
  });
});

describe("toClaimed", () => {
  it.each([
    ["not a list", { rows: [] }],
    ["an unknown kind", [{ ...row, kind: "newsletter" }]],
    ["a row without its claim id", [{ ...row, claim_id: null }]],
  ])("refuses %s", (_, data) => {
    expect(() => toClaimed(data)).toThrow();
  });

  it("keeps a missing payload as null", () => {
    expect(toClaimed([{ ...row, payload: null }])[0]?.payload).toBeNull();
  });
});
