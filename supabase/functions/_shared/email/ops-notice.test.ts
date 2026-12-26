import { describe, expect, it, vi } from "vitest";
import {
  type OpsNotice,
  opsNoticeDatabase,
  opsNoticeEmail,
  sendOpsNotice,
  toNotice,
} from "./ops-notice";
import type { SendOutcome } from "./resend";

const notice: OpsNotice = {
  sendTo: "ops@example.com",
  date: "2026-12-26",
  unreviewedPayments: 1,
  failedEmails: 2,
  failedJobs: 0,
};

function deps({
  due = notice as OpsNotice | null,
  outcome = { status: "sent", id: "re_1" } as SendOutcome,
} = {}) {
  return {
    claim: vi.fn(async () => due),
    finish: vi.fn(async () => {}),
    send: vi.fn(async () => outcome),
    fromAddress: "receipts@example.com",
    log: vi.fn(),
  };
}

describe("sendOpsNotice", () => {
  it("does nothing when no notice is due (switched off, sent, or nothing to say)", async () => {
    const d = deps({ due: null });
    expect(await sendOpsNotice(d)).toBe("none");
    expect(d.send).not.toHaveBeenCalled();
    expect(d.finish).not.toHaveBeenCalled();
  });

  it("sends the claimed notice once and records the day", async () => {
    const d = deps();
    expect(await sendOpsNotice(d)).toBe("sent");
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"OneGlitch" <receipts@example.com>',
        to: "ops@example.com",
        // One key a day: Resend won't deliver a second.
        idempotencyKey: "ops-notice/2026-12-26",
      }),
    );
    expect(d.finish).toHaveBeenCalledWith("2026-12-26");
  });

  it("records nothing when the send fails, so it is tried again", async () => {
    const d = deps({ outcome: { status: "retry", code: "network" } });
    expect(await sendOpsNotice(d)).toBe("not_sent");
    expect(d.finish).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalledWith(
      "email-outbox: daily notice not sent (network)",
    );
  });

  it("takes Resend's 409 as already delivered today", async () => {
    const d = deps({
      outcome: { status: "failed", code: "invalid_idempotent_request" },
    });
    expect(await sendOpsNotice(d)).toBe("sent");
    expect(d.finish).toHaveBeenCalledWith("2026-12-26");
  });

  it.each(["claim", "finish"] as const)(
    "never throws when %s fails, and never logs the address",
    async (step) => {
      const d = deps();
      d[step].mockRejectedValueOnce(new Error("ops@example.com"));
      expect(await sendOpsNotice(d)).toBe("not_sent");
      for (const [line] of d.log.mock.calls)
        expect(line).not.toContain("ops@example.com");
    },
  );
});

describe("opsNoticeEmail", () => {
  it("says how many of each and where to look, in text and HTML", () => {
    const { subject, text, html } = opsNoticeEmail(notice);
    expect(subject).toBe("OneGlitch: 3 things need a look");
    for (const body of [text, html]) {
      expect(body).toContain("1 payment that matched no order");
      expect(body).toContain("2 emails that failed for good");
      expect(body).toContain("0 failed runs of a scheduled job");
      expect(body).toContain("unmatched_payment_events");
      expect(body).toContain("2026-12-26 (IST)");
      // Where it goes is the envelope's business, not the body's.
      expect(body).not.toContain("ops@example.com");
    }
  });

  it("counts one thing in the singular", () => {
    const one = {
      ...notice,
      unreviewedPayments: 0,
      failedEmails: 0,
      failedJobs: 1,
    };
    const { subject, text } = opsNoticeEmail(one);
    expect(subject).toBe("OneGlitch: 1 thing needs a look");
    expect(text).toContain("1 failed run of a scheduled job");
  });
});

describe("opsNoticeDatabase", () => {
  const row = {
    send_to: "ops@example.com",
    notice_date: "2026-12-26",
    unreviewed_payments: 1,
    failed_emails: 2,
    failed_jobs: 0,
  };

  it("claims through claim_ops_notice and reads its one row", async () => {
    const rpc = vi.fn(async () => ({ data: [row], error: null }));
    expect(await opsNoticeDatabase(rpc).claim()).toEqual(notice);
    expect(rpc).toHaveBeenCalledWith("claim_ops_notice", {});
  });

  it("reads no row as no notice", () => {
    expect(toNotice([])).toBeNull();
  });

  it.each([
    ["not a list", null],
    ["a row without an address", [{ ...row, send_to: null }]],
    ["a day of another shape", [{ ...row, notice_date: "26 Dec" }]],
    ["a count that isn't one", [{ ...row, failed_jobs: "0" }]],
  ])("throws on %s", (_, data) => {
    expect(() => toNotice(data)).toThrow("claim_ops_notice");
  });

  it("finishes through finish_ops_notice with the day", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    await opsNoticeDatabase(rpc).finish("2026-12-26");
    expect(rpc).toHaveBeenCalledWith("finish_ops_notice", {
      notice_date: "2026-12-26",
    });
  });

  it("reports a failed call by its code only", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { code: "42501" } }));
    await expect(opsNoticeDatabase(rpc).claim()).rejects.toThrow(
      "claim_ops_notice failed (42501)",
    );
    await expect(opsNoticeDatabase(rpc).finish("2026-12-26")).rejects.toThrow(
      "finish_ops_notice failed (42501)",
    );
  });
});
