import { describe, expect, it, vi } from "vitest";
import type { OpsNoticeResult } from "../_shared/email/ops-notice";
import { handleSweepRequest, TOKEN_HEADER } from "./handler";

// A made-up token for tests only.
const token = "ab".repeat(32);
const counts = { sent: 2, retry: 1, quota: 0, conflict: 0, released: 0 };

function request({ method = "POST", header = token as string | null } = {}) {
  const headers = new Headers();
  if (header !== null) headers.set(TOKEN_HEADER, header);
  return new Request("https://example.test/functions/v1/email-outbox", {
    method,
    headers,
  });
}

function deps({
  allowed = true as boolean | Error,
  configured = true,
  sweepError = false,
  noticeResult = "none" as OpsNoticeResult,
} = {}) {
  return {
    checkToken: vi.fn(async () => {
      if (allowed instanceof Error) throw allowed;
      return allowed;
    }),
    sweepFn: vi.fn(async () => {
      if (sweepError) throw new Error("database down");
      return counts;
    }),
    get sweep() {
      return configured ? this.sweepFn : null;
    },
    notice: vi.fn(async () => noticeResult),
    log: vi.fn(),
  };
}

const answer = async (response: Response) => ({
  status: response.status,
  ...((await response.json()) as Record<string, unknown>),
});

describe("handleSweepRequest", () => {
  it("sweeps with the right token and answers the counts", async () => {
    const d = deps();
    expect(await answer(await handleSweepRequest(request(), d))).toEqual({
      status: 200,
      outcome: "swept",
      ...counts,
      notice: "none",
    });
    expect(d.checkToken).toHaveBeenCalledWith(token);
  });

  it("runs the daily notice after the sweep and answers its outcome", async () => {
    const d = deps({ noticeResult: "sent" });
    const body = await answer(await handleSweepRequest(request(), d));
    expect(body).toMatchObject({ status: 200, notice: "sent" });
    expect(d.sweepFn.mock.invocationCallOrder[0]).toBeLessThan(
      d.notice.mock.invocationCallOrder[0]!,
    );
  });

  it.each([
    ["a wrong token", { allowed: false }],
    ["Resend not set up", { configured: false }],
    ["a sweep that stopped", { sweepError: true }],
  ])("sends no daily notice after %s", async (_, options) => {
    const d = deps(options);
    await handleSweepRequest(request(), d);
    expect(d.notice).not.toHaveBeenCalled();
  });

  it.each([
    ["no token", null],
    ["a token of the wrong shape", "not-a-token"],
  ])("refuses %s without asking the database", async (_, header) => {
    const d = deps();
    expect((await handleSweepRequest(request({ header }), d)).status).toBe(401);
    expect(d.checkToken).not.toHaveBeenCalled();
    expect(d.sweepFn).not.toHaveBeenCalled();
  });

  it("refuses a token the database doesn't know, and sweeps nothing", async () => {
    const d = deps({ allowed: false });
    expect((await handleSweepRequest(request(), d)).status).toBe(401);
    expect(d.sweepFn).not.toHaveBeenCalled();
  });

  it("answers 503 and claims nothing while Resend isn't set up", async () => {
    const d = deps({ configured: false });
    expect(await answer(await handleSweepRequest(request(), d))).toEqual({
      status: 503,
      outcome: "not_configured",
    });
    expect(d.sweepFn).not.toHaveBeenCalled();
  });

  it.each([
    ["the token check", { allowed: new Error("down") }],
    ["the sweep", { sweepError: true }],
  ])("answers 500 when %s fails", async (_, options) => {
    expect((await handleSweepRequest(request(), deps(options))).status).toBe(
      500,
    );
  });

  it("answers 405 to anything but POST", async () => {
    expect(
      (await handleSweepRequest(request({ method: "GET" }), deps())).status,
    ).toBe(405);
  });
});
