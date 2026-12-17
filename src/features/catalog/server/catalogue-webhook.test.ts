import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sign } from "@/lib/webhooks/signature";

vi.mock("server-only", () => ({}));
// catalogue.ts (for catalogueTag) imports the database client; not used here.
vi.mock("@/lib/supabase/public", () => ({ createPublicClient: vi.fn() }));
vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const { handleCatalogueWebhook, MAX_BODY_BYTES } =
  await import("./catalogue-webhook");

// A made-up value for tests only.
const secret = "test-secret-not-used-anywhere-else-0123456789";
const now = 1_765_000_000;

function signedRequest(
  body: string,
  { key = secret, timestamp = String(now) } = {},
) {
  return new Request("https://example.test/api/webhooks/catalogue", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-thela-timestamp": timestamp,
      "x-thela-signature": sign(key, timestamp, body),
    },
    body,
  });
}

describe("handleCatalogueWebhook", () => {
  // One log of both, so a test can check the order they happened in.
  const calls: string[] = [];
  const expireTag = vi.fn((tag: string) => void calls.push(`expire ${tag}`));
  const signalChanged = vi.fn(
    (shops: string[]) => void calls.push(`signal ${shops.join(",")}`),
  );
  const run = (request: Request, { configured = true } = {}) =>
    handleCatalogueWebhook(request, {
      secret: configured ? secret : undefined,
      expireTag,
      signalChanged,
      nowSeconds: now,
    });

  beforeEach(() => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    expireTag.mockClear();
    signalChanged.mockClear();
    calls.length = 0;
  });

  it("signals the shops' open pages once, after every tag has expired", async () => {
    await run(
      signedRequest(
        '{"shops": ["kesari-oven", "tulasi-kirana", "kesari-oven"]}',
      ),
    );
    expect(calls).toEqual([
      "expire catalogue:kesari-oven",
      "expire catalogue:tulasi-kirana",
      "signal kesari-oven,tulasi-kirana",
    ]);
  });

  it("signals nothing when it refuses the request", async () => {
    await run(signedRequest('{"shops": ["kesari-oven"]}', { key: "guessed" }));
    await run(signedRequest("not json"));
    await run(signedRequest('{"shops": ["kesari-oven"]}'), {
      configured: false,
    });
    expect(signalChanged).not.toHaveBeenCalled();
  });

  it("expires each listed shop's catalogue once", async () => {
    const response = await run(
      signedRequest(
        '{"shops": ["kesari-oven", "tulasi-kirana", "kesari-oven"]}',
      ),
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      expired: ["kesari-oven", "tulasi-kirana"],
    });
    expect(expireTag.mock.calls).toEqual([
      ["catalogue:kesari-oven"],
      ["catalogue:tulasi-kirana"],
    ]);
  });

  it("does the same for a repeated delivery (idempotent)", async () => {
    const body = '{"shops": ["kesari-oven"]}';
    await run(signedRequest(body));
    await run(signedRequest(body));
    expect(expireTag.mock.calls).toEqual([
      ["catalogue:kesari-oven"],
      ["catalogue:kesari-oven"],
    ]);
  });

  it("refuses a request signed with another secret", async () => {
    const response = await run(
      signedRequest('{"shops": ["kesari-oven"]}', { key: "guessed" }),
    );
    expect(response.status).toBe(401);
    expect(expireTag).not.toHaveBeenCalled();
  });

  it("refuses an unsigned request", async () => {
    const response = await run(
      new Request("https://example.test/", {
        method: "POST",
        body: '{"shops": ["kesari-oven"]}',
      }),
    );
    expect(response.status).toBe(401);
  });

  it("refuses a replayed (old) request", async () => {
    const response = await run(
      signedRequest('{"shops": ["kesari-oven"]}', {
        timestamp: String(now - 3600),
      }),
    );
    expect(response.status).toBe(401);
    expect(expireTag).not.toHaveBeenCalled();
  });

  it.each([
    "not json",
    "{}",
    '{"shops": []}',
    '{"shops": ["Bad..Slug"]}',
    '{"shops": "kesari-oven"}',
  ])("refuses a signed but invalid body: %s", async (body) => {
    const response = await run(signedRequest(body));
    expect(response.status).toBe(400);
    expect(expireTag).not.toHaveBeenCalled();
  });

  it("refuses an oversized body before checking anything else", async () => {
    const body = `{"shops": ["${"a".repeat(MAX_BODY_BYTES)}"]}`;
    const response = await run(signedRequest(body));
    expect(response.status).toBe(413);
    expect(expireTag).not.toHaveBeenCalled();
    expect(signalChanged).not.toHaveBeenCalled();
  });

  it("answers 503 and does nothing when the secret isn't configured", async () => {
    const response = await run(signedRequest('{"shops": ["kesari-oven"]}'), {
      configured: false,
    });
    expect(response.status).toBe(503);
    expect(expireTag).not.toHaveBeenCalled();
  });
});
