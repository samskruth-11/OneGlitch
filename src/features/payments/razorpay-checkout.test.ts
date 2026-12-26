import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type * as Module from "./razorpay-checkout";

// The loader remembers its script between calls, so each test gets a fresh
// copy of the module and a page without Razorpay.
let mod: typeof Module;
beforeEach(async () => {
  vi.resetModules();
  mod = await import("./razorpay-checkout");
  delete window.Razorpay;
  document.head.innerHTML = "";
});
afterEach(() => vi.useRealTimers());

const script = () =>
  document.head.querySelector<HTMLScriptElement>(
    `script[src="${mod.CHECKOUT_SCRIPT_URL}"]`,
  );

/** A stand-in for window.Razorpay that records its options. */
function fakeRazorpay() {
  const opened: Array<ConstructorParameters<Module.RazorpayConstructor>[0]> =
    [];
  const Razorpay = vi.fn(function (
    options: ConstructorParameters<Module.RazorpayConstructor>[0],
  ) {
    opened.push(options);
    return { open: vi.fn() };
  }) as unknown as Module.RazorpayConstructor;
  return { Razorpay, opened };
}

const details: Module.PaymentDetails = {
  keyId: "rzp_test_FakeKey0123",
  razorpayOrderId: "order_Fake1",
  amountPaise: 8500,
  shopName: "Kesari Oven",
  description: "Your order from Kesari Oven",
  customer: { name: "Test Shopper", phone: "9876500001" },
  timeoutSeconds: 600,
};

describe("loadRazorpay", () => {
  it("adds Razorpay's script once and resolves when it has loaded", async () => {
    const { Razorpay } = fakeRazorpay();
    const first = mod.loadRazorpay();
    const second = mod.loadRazorpay();
    expect(document.head.querySelectorAll("script")).toHaveLength(1);

    window.Razorpay = Razorpay;
    script()!.dispatchEvent(new Event("load"));

    await expect(first).resolves.toBe(Razorpay);
    await expect(second).resolves.toBe(Razorpay);
  });

  it("fails when the script is blocked, and can be tried again", async () => {
    const attempt = mod.loadRazorpay();
    script()!.dispatchEvent(new Event("error"));
    await expect(attempt).rejects.toThrow("blocked or offline");
    expect(script()).toBeNull();

    mod.loadRazorpay();
    expect(script()).not.toBeNull();
  });

  it("gives up after its timeout", async () => {
    vi.useFakeTimers();
    const attempt = mod.loadRazorpay(1000);
    vi.advanceTimersByTime(1000);
    await expect(attempt).rejects.toThrow("timed out");
  });
});

describe("payWithRazorpay", () => {
  it("opens the window for the Razorpay order, with the shopper's details", async () => {
    const { Razorpay, opened } = fakeRazorpay();
    const done = mod.payWithRazorpay(details, async () => Razorpay);
    await vi.waitFor(() => expect(opened).toHaveLength(1));

    expect(opened[0]).toMatchObject({
      key: "rzp_test_FakeKey0123",
      order_id: "order_Fake1",
      amount: 8500,
      currency: "INR",
      name: "Kesari Oven",
      prefill: { name: "Test Shopper", contact: "+919876500001" },
      // The window closes when the server's hold on the order ends.
      timeout: 600,
    });
    opened[0]!.handler({
      razorpay_payment_id: "pay_Fake1",
      razorpay_order_id: "order_Fake1",
      razorpay_signature: "x",
    });
    // Razorpay's proof is handed on, for our server to check.
    await expect(done).resolves.toEqual({
      kind: "paid",
      razorpayOrderId: "order_Fake1",
      razorpayPaymentId: "pay_Fake1",
      signature: "x",
    });
  });

  it("says dismissed when the shopper closes the window", async () => {
    const { Razorpay, opened } = fakeRazorpay();
    const done = mod.payWithRazorpay(details, async () => Razorpay);
    await vi.waitFor(() => expect(opened).toHaveLength(1));

    opened[0]!.modal.ondismiss();
    await expect(done).resolves.toEqual({ kind: "dismissed" });
  });

  it("says unavailable when the script can't load", async () => {
    await expect(
      mod.payWithRazorpay(details, () => Promise.reject(new Error("x"))),
    ).resolves.toEqual({ kind: "unavailable" });
  });

  // It used to reject, outside the caller's try, so the tap
  // ended with no message.
  it.each([
    [
      "making the window throws",
      vi.fn(function () {
        throw new Error("bad options");
      }),
    ],
    [
      "opening it throws",
      vi.fn(function () {
        return {
          open: () => {
            throw new Error("blocked");
          },
        };
      }),
    ],
  ])("says unavailable when %s", async (_, Broken) => {
    await expect(
      mod.payWithRazorpay(
        details,
        async () => Broken as unknown as Module.RazorpayConstructor,
      ),
    ).resolves.toEqual({ kind: "unavailable" });
  });
});
