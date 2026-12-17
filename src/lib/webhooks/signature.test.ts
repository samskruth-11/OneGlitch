import { describe, expect, it } from "vitest";
import { sign, TOLERANCE_SECONDS, verifySignature } from "./signature";

// A made-up value for tests only.
const secret = "test-secret-not-used-anywhere-else-0123456789";
const now = 1_765_000_000;
const timestamp = String(now);
const body = '{"shops": ["kesari-oven"]}';

const check = (overrides: Partial<Parameters<typeof verifySignature>[0]>) =>
  verifySignature({
    secret,
    timestamp,
    signature: sign(secret, timestamp, body),
    body,
    nowSeconds: now,
    ...overrides,
  });

describe("sign", () => {
  it("is HMAC-SHA256 of '<timestamp>.<body>' in hex", () => {
    // Known answer, computed independently with
    // `printf '1.x' | openssl dgst -sha256 -hmac key`, so a change of
    // algorithm, encoding or message layout fails here. Postgres computes
    // the same value (migration catalogue_webhook).
    expect(sign("key", "1", "x")).toBe(
      "fc4913c41a7bf793267e2a384f3261c9436ec2cd097bd745e7b0d99113f510ec",
    );
  });
});

describe("verifySignature", () => {
  it("accepts a fresh request signed with the secret", () => {
    expect(check({})).toBe("ok");
  });

  it("accepts a timestamp at the edge of the window, either side", () => {
    expect(check({ nowSeconds: now + TOLERANCE_SECONDS })).toBe("ok");
    expect(check({ nowSeconds: now - TOLERANCE_SECONDS })).toBe("ok");
  });

  it("refuses an old (replayed) or far-future request", () => {
    expect(check({ nowSeconds: now + TOLERANCE_SECONDS + 1 })).toBe("stale");
    expect(check({ nowSeconds: now - TOLERANCE_SECONDS - 1 })).toBe("stale");
  });

  it("refuses a changed body", () => {
    expect(check({ body: '{"shops": ["tulasi-kirana"]}' })).toBe(
      "bad-signature",
    );
  });

  it("refuses a signature made with another secret", () => {
    expect(check({ signature: sign("another-secret", timestamp, body) })).toBe(
      "bad-signature",
    );
  });

  it("refuses a changed timestamp, because it's signed too", () => {
    const later = String(now + 10);
    expect(check({ timestamp: later })).toBe("bad-signature");
  });

  it.each([
    { timestamp: null },
    { timestamp: "" },
    { timestamp: "12.5" },
    { timestamp: "soon" },
    { signature: null },
    { signature: "abc" },
    { signature: "Z".repeat(64) },
    { signature: "a".repeat(63) },
  ])("calls %j malformed", (overrides) => {
    expect(check(overrides)).toBe("malformed");
  });
});
