import { describe, expect, it, vi } from "vitest";
import { type EmailMessage, RESEND_URL, sendWithResend } from "./resend";

// Made-up values for tests only.
const apiKey = "test-resend-key-not-used-anywhere";
const message: EmailMessage = {
  from: '"Kesari Oven" <receipts@example.test>',
  to: "asha@example.test",
  subject: "Receipt from Kesari Oven: ₹80 paid",
  html: "<p>Paid</p>",
  text: "Paid",
  idempotencyKey: "receipt/0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
};

/** A fetch that answers once with this status and JSON body. */
const answering = (status: number, body: unknown) =>
  vi.fn(async () => Response.json(body, { status }));

describe("sendWithResend", () => {
  it("posts the email with the key, JSON and the idempotency key", async () => {
    const fetchFn = answering(200, { id: "email-id-1" });
    await sendWithResend(apiKey, message, fetchFn);

    const [url, init] = fetchFn.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(RESEND_URL);
    expect(init.method).toBe("POST");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBe(`Bearer ${apiKey}`);
    expect(headers.get("content-type")).toBe("application/json");
    expect(headers.get("idempotency-key")).toBe(message.idempotencyKey);
    expect(JSON.parse(init.body as string)).toEqual({
      from: message.from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("is sent when Resend answers with an id", async () => {
    await expect(
      sendWithResend(apiKey, message, answering(200, { id: "email-id-1" })),
    ).resolves.toEqual({ status: "sent", id: "email-id-1" });
  });

  it("asks for a retry when a success has no id", async () => {
    await expect(
      sendWithResend(apiKey, message, answering(200, {})),
    ).resolves.toEqual({ status: "retry", code: "bad_reply" });
  });

  it.each([
    [429, "rate_limit_exceeded"],
    [409, "concurrent_idempotent_requests"],
    [409, "resource_locked"],
    [500, "application_error"],
    [503, "service_unavailable"],
  ])("asks for a retry on %i %s", async (status, name) => {
    await expect(
      sendWithResend(apiKey, message, answering(status, { name })),
    ).resolves.toEqual({ status: "retry", code: name });
  });

  it.each([
    [422, "validation_error"],
    [403, "validation_error"],
    [401, "missing_api_key"],
    [409, "invalid_idempotent_request"],
    [429, "daily_quota_exceeded"],
  ])("fails without a retry on %i %s", async (status, name) => {
    await expect(
      sendWithResend(apiKey, message, answering(status, { name })),
    ).resolves.toEqual({ status: "failed", code: name });
  });

  it("names the status when an error has no name", async () => {
    const fetchFn = vi.fn(async () => new Response("oops", { status: 502 }));
    await expect(sendWithResend(apiKey, message, fetchFn)).resolves.toEqual({
      status: "retry",
      code: "http_502",
    });
  });

  // Resend uses 429 for "slow down" (retry) and
  // for a used-up quota (don't), told apart by the error's name. A 429 with
  // no name to read (a body that isn't Resend's JSON) was treated like the
  // quota, and the receipt was never tried again.
  it("asks for a retry on a 429 it can't read the reason of", async () => {
    const fetchFn = vi.fn(
      async () => new Response("Too Many Requests", { status: 429 }),
    );
    await expect(sendWithResend(apiKey, message, fetchFn)).resolves.toEqual({
      status: "retry",
      code: "http_429",
    });
  });

  it("asks for a retry when the network fails or times out", async () => {
    const fetchFn = vi.fn(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    await expect(sendWithResend(apiKey, message, fetchFn)).resolves.toEqual({
      status: "retry",
      code: "network",
    });
  });
});
