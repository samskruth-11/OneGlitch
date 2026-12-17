import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { razorpayKeys } = await import("./razorpay");

// Made-up values for tests only, shaped like Razorpay's.
const keyId = "rzp_test_FakeKey0123";
const keySecret = "fake-secret-for-tests-0123";

describe("razorpayKeys", () => {
  it("returns a test key pair", () => {
    expect(
      razorpayKeys({ RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: keySecret }),
    ).toEqual({ keyId, keySecret });
  });

  it("returns nothing when neither is set (payments unavailable)", () => {
    expect(razorpayKeys({})).toBeUndefined();
    expect(
      razorpayKeys({ RAZORPAY_KEY_ID: "", RAZORPAY_KEY_SECRET: "" }),
    ).toBeUndefined();
  });

  it.each([
    [
      "a live key",
      {
        RAZORPAY_KEY_ID: "rzp_live_FakeKey0123",
        RAZORPAY_KEY_SECRET: keySecret,
      },
      "RAZORPAY_KEY_ID must be a test key",
    ],
    [
      "a secret without its key id",
      { RAZORPAY_KEY_SECRET: keySecret },
      "RAZORPAY_KEY_ID is missing",
    ],
    [
      "a key id without its secret",
      { RAZORPAY_KEY_ID: keyId },
      "RAZORPAY_KEY_SECRET is missing",
    ],
    [
      "a placeholder secret",
      { RAZORPAY_KEY_ID: keyId, RAZORPAY_KEY_SECRET: "changeme" },
      "RAZORPAY_KEY_SECRET is too short",
    ],
  ])("refuses %s, naming the rule", (_, env, message) => {
    expect(() => razorpayKeys(env)).toThrow(message);
  });

  it("never puts a value in its error message", () => {
    const secret = "short-secret";
    let message = "";
    try {
      razorpayKeys({
        RAZORPAY_KEY_ID: "rzp_live_Leaky0123",
        RAZORPAY_KEY_SECRET: secret,
      });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).not.toBe("");
    expect(message).not.toContain(secret);
    expect(message).not.toContain("Leaky0123");
  });
});
