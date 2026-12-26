import { Activity } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCartStore } from "@/features/cart/cart-store";
import { cartView } from "@/features/cart/cart-view";
import {
  bakeryProducts,
  cartProduct,
  idOf,
} from "@/features/cart/test-fixtures";
import { IntlProvider } from "@/features/i18n/test-utils";
import { checkoutKey } from "./checkout-key";
import { lastOrderToken } from "./last-order";
import { usePlaceOrder } from "./use-place-order";

// The real actions run on the server (headers, the admin client, the
// Razorpay secret); the router needs Next.js; Razorpay's window needs
// Razorpay. All four are replaced with fakes that record calls.
const {
  placeOrderAction,
  releasePaymentWindowAction,
  confirmPaymentAction,
  refresh,
  payWithRazorpay,
} = vi.hoisted(() => ({
  placeOrderAction: vi.fn(),
  releasePaymentWindowAction: vi.fn(async () => {}),
  confirmPaymentAction: vi.fn(),
  refresh: vi.fn(),
  payWithRazorpay: vi.fn(),
}));
vi.mock("./server/place-order-action", () => ({
  placeOrderAction,
  releasePaymentWindowAction,
}));
// The poller has its own tests (use-payment-settled.test.tsx); here it
// records which order it would watch and lets a test settle it.
const settle = vi.hoisted(() => ({
  token: null as string | null,
  onSettled: (() => {}) as (how: "paid" | "failed") => void,
}));
vi.mock("./use-payment-settled", () => ({
  usePaymentSettled: (
    order: { viewToken: string } | null,
    onSettled: (how: "paid" | "failed") => void,
  ) => {
    settle.token = order?.viewToken ?? null;
    settle.onSettled = onSettled;
  },
}));
vi.mock("@/features/payments/server/confirm-payment-action", () => ({
  confirmPaymentAction,
}));
vi.mock("@/features/i18n/navigation", () => ({
  useRouter: () => ({ refresh }),
}));
vi.mock("@/features/payments/razorpay-checkout", () => ({ payWithRazorpay }));

/** What Razorpay's window hands back when the payment went through. */
const razorpayPaid = {
  kind: "paid",
  razorpayOrderId: "order_Fake1",
  razorpayPaymentId: "pay_Fake1",
  signature: "f".repeat(64),
};

const view = cartView(
  [
    { productId: idOf("ladi-pav"), quantity: 2 },
    { productId: idOf("plum-cake"), quantity: 1 },
    { productId: idOf("milk-bread"), quantity: 1 },
  ],
  bakeryProducts,
);

const customer = {
  name: "Asha Rao",
  phone: "9876543210",
  email: "asha@example.com",
  house: "12, Sai Residency",
  street: "2nd Cross, Vidyanagar",
  landmark: "",
  pinCode: "580021",
};

function setup(cart = view) {
  return renderHook(
    () =>
      usePlaceOrder({
        shop: "kesari-oven",
        shopName: "Kesari Oven",
        view: cart,
      }),
    { wrapper: IntlProvider },
  ).result;
}

beforeEach(() => {
  placeOrderAction.mockReset();
  releasePaymentWindowAction.mockClear();
  confirmPaymentAction.mockReset();
  refresh.mockReset();
  payWithRazorpay.mockReset();
  sessionStorage.clear();
  localStorage.clear(); // the checkout key
  act(() => useCartStore.setState({ carts: {} }));
});

/**
 * The cart's order, its payment window handed out (the server checked its
 * total against the Pay button's: 2 × ₹40 + ₹45.50).
 */
const saved = {
  ok: true,
  order: { orderId: "o1", viewToken: "t1", totalPaise: 12550 },
  payment: {
    kind: "pay",
    keyId: "rzp_test_FakeKey0123",
    razorpayOrderId: "order_Fake1",
    amountPaise: 12550,
    windowId: "9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a",
    windowSeconds: 600,
  },
};

const QUOTE = "8b1f7c56-3c1e-4d8a-9a51-2f4b0c9d1e23";

/** The checkout key each call to the action carried, in order. */
const sentKeys = () =>
  placeOrderAction.mock.calls.map(
    ([request]) => (request as { checkoutKey: string }).checkoutKey,
  );

describe("usePlaceOrder", () => {
  it("sends the shop, the customer and only the lines that can be ordered", async () => {
    placeOrderAction.mockResolvedValue({ ok: false, reason: "rate_limited" });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(placeOrderAction).toHaveBeenCalledWith({
      checkoutKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      shop: "kesari-oven",
      customer,
      // By product id, never by slug; the sold-out cake isn't sent.
      lines: [
        { productId: idOf("ladi-pav"), quantity: 2 },
        { productId: idOf("milk-bread"), quantity: 1 },
      ],
      // Only compared with the order's total on the server.
      shownTotalPaise: 12550,
      acceptedQuote: null,
    });
  });

  it("sends the same checkout key on every try, after a refresh too", async () => {
    placeOrderAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const page = setup();
    await act(() => page.current.onSubmit(customer));
    await act(() => page.current.onSubmit(customer));
    // A refresh or a new tab: a new page (a new hook), the same localStorage.
    const refreshed = setup();
    await act(() => refreshed.current.onSubmit(customer));

    const [first, ...rest] = sentKeys();
    expect(first).toBeDefined();
    expect(rest).toEqual([first, first]);
  });

  // The server holds the cart's checkout and decides when an order is
  // replaced. The page used to answer a refusal by making a new key and
  // sending again (the review's "rotate-and-retry"), which could start a
  // second order while the first was still payable in another tab.
  // The cart's earlier order was paid with other details (a shared
  // device): the server keeps that order as the old key's checkout, so the
  // page moves to a new key; nothing about the order is shown, and the
  // cart is left alone for the next tap to order.
  it("starts a new key after 'paid earlier', keeping the cart", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({ ok: false, reason: "paid_earlier" });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toEqual({
      message: expect.stringContaining("already been paid"),
    });
    expect(checkoutKey("kesari-oven")).not.toBe(keyBefore);
    expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);
    expect(result.current.alreadyPaid).toBeNull();
  });

  // Another cart's order for this number may be mid-payment. Nothing is
  // changed and nothing about that order is shown.
  it("says the number may be mid-payment, changing nothing", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({ ok: false, reason: "phone_busy" });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "A payment with this mobile number may still be in progress at this shop. Check your messages or email for a receipt, or try again in about 15 minutes. Your cart is kept.",
    });
    expect(checkoutKey("kesari-oven")).toBe(keyBefore);
    expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);
  });

  it("never makes a new key or sends twice on its own", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "payment_in_progress",
    });
    const result = setup();

    await act(() => result.current.onSubmit(customer));
    await act(() => result.current.onSubmit(customer));

    const [first, second] = sentKeys();
    expect(sentKeys()).toHaveLength(2);
    expect(second).toBe(first);
  });

  // The shopper approved an earlier payment and this page never
  // heard; they changed something and tapped Pay again.
  it("shows the order already paid for, and starts no second order or payment", async () => {
    const viewToken = "0123456789abcdef0123456789abcdef";
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 3 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "already_paid",
      viewToken,
      lines: [{ productId: idOf("ladi-pav"), quantity: 3 }],
    });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toBeUndefined();
    expect(placeOrderAction).toHaveBeenCalledOnce();
    expect(payWithRazorpay).not.toHaveBeenCalled();
    expect(result.current.alreadyPaid).toEqual({ viewToken });
    expect(result.current.paid).toBeNull();
    // That checkout is over: its cart and key go, its order stays in reach.
    expect(useCartStore.getState().carts["kesari-oven"]).toBeUndefined();
    expect(checkoutKey("kesari-oven")).not.toBe(keyBefore);
    expect(lastOrderToken("kesari-oven")).toBe(viewToken);
  });

  // The whole cart used to be emptied, so what the
  // shopper added AFTER that payment (the reason they tapped Pay again)
  // vanished with it. Only what the paid order holds leaves the cart.
  it("keeps what was added since the order that was already paid", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [
            { productId: idOf("ladi-pav"), quantity: 3 },
            { productId: idOf("milk-bread"), quantity: 1 },
          ],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "already_paid",
      viewToken: "0123456789abcdef0123456789abcdef",
      lines: [{ productId: idOf("ladi-pav"), quantity: 2 }],
    });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(useCartStore.getState().carts["kesari-oven"]).toEqual([
      { productId: idOf("ladi-pav"), quantity: 1 },
      { productId: idOf("milk-bread"), quantity: 1 },
    ]);
  });

  // An order takes at most 50 different items.
  // A 51-item cart was sent anyway, refused as "invalid_cart", and the
  // shopper was told the shop's list had changed and to try again, which
  // could never work. Now the page says the real reason and sends nothing.
  it("says an order holds at most 50 different items, and sends nothing", async () => {
    const slugs = Array.from({ length: 51 }, (_, i) => `item-${i + 1}`);
    const big = cartView(
      slugs.map((slug) => ({ productId: idOf(slug), quantity: 1 })),
      slugs.map((slug) => cartProduct({ slug })),
    );
    const result = setup(big);

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toEqual({
      message:
        "One order can have up to 50 different items, and your cart has 51. Remove 1 to place this order.",
    });
    expect(placeOrderAction).not.toHaveBeenCalled();
  });

  it("asks the shopper to wait while an earlier payment is still going through", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 3 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "payment_in_progress",
    });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "A payment you started a moment ago is still going through. Wait a minute, then tap Pay again: you won’t be charged twice.",
    });
    // Nothing is given up: the next tap asks again with the same key.
    expect(placeOrderAction).toHaveBeenCalledOnce();
    expect(checkoutKey("kesari-oven")).toBe(keyBefore);
    expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);
  });

  // The button said "Pay ₹125.50"; the server's order is ₹130.
  it("says the new total, then sends back the server's quote for this cart", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "total_changed",
      totalPaise: 13000,
      quote: QUOTE,
    });
    const result = setup();

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "A price changed while you were ordering: the total is now ₹130. Check your order, then tap Pay again. Nothing has been charged.",
    });
    expect(payWithRazorpay).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledOnce();

    // The refresh didn't bring the new price (a cached catalogue that
    // missed the change): the next tap, for the same cart, names the quote
    // the shopper was told about, and the server goes ahead for it.
    await act(() => result.current.onSubmit(customer));
    expect(placeOrderAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ acceptedQuote: QUOTE }),
    );
  });

  // The review's case: told about cart A's total, then cart B. Accepting
  // A's total must not accept B's, even when the numbers match.
  it("drops the quote when the cart changes", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "total_changed",
      totalPaise: 13000,
      quote: QUOTE,
    });
    let cart = view;
    const result = renderHook(
      () => usePlaceOrder({ shop: "kesari-oven", shopName: "K", view: cart }),
      { wrapper: IntlProvider },
    );
    await act(() => result.result.current.onSubmit(customer));

    cart = cartView(
      [{ productId: idOf("milk-bread"), quantity: 2 }],
      bakeryProducts,
    );
    result.rerender();
    await act(() => result.result.current.onSubmit(customer));

    expect(placeOrderAction).toHaveBeenLastCalledWith(
      expect.objectContaining({ acceptedQuote: null }),
    );
  });

  // Found in a code review: the shopper leaves while our server
  // is still checking Razorpay's proof; the answer lands on a hidden page.
  it("doesn't bring the paid screen back when the answer arrives after the page was hidden", async () => {
    let mode: "visible" | "hidden" = "visible";
    const page = renderHook(
      () =>
        usePlaceOrder({ shop: "kesari-oven", shopName: "Kesari Oven", view }),
      {
        wrapper: ({ children }) => (
          <IntlProvider>
            <Activity mode={mode}>{children}</Activity>
          </IntlProvider>
        ),
      },
    );
    let answer: (value: { confirmed: boolean }) => void = () => {};
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue(razorpayPaid);
    confirmPaymentAction.mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );

    let submitted!: Promise<unknown>;
    act(() => {
      submitted = page.result.current.onSubmit(customer);
    });
    await vi.waitFor(() => expect(confirmPaymentAction).toHaveBeenCalled());
    mode = "hidden";
    page.rerender();
    await act(async () => {
      answer({ confirmed: true });
      await submitted;
    });
    mode = "visible";
    page.rerender();

    expect(page.result.current.paid).toBeNull();
    // The order itself isn't lost: the cart is emptied and its page kept.
    expect(useCartStore.getState().carts["kesari-oven"]).toBeUndefined();
  });

  it("opens Razorpay's window for the saved order, with the shopper's details", async () => {
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue({ kind: "dismissed" });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(payWithRazorpay).toHaveBeenCalledWith({
      keyId: "rzp_test_FakeKey0123",
      razorpayOrderId: "order_Fake1",
      amountPaise: 12550,
      shopName: "Kesari Oven",
      description: "Your order from Kesari Oven",
      customer: { name: "Asha Rao", phone: "9876543210" },
      // The window closes when the server's hold on the order ends.
      timeoutSeconds: 600,
    });
  });

  it("once paid: empties the shop's cart and starts a new key for next time", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
          "mallige-flowers": [{ productId: idOf("jasmine"), quantity: 1 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue(razorpayPaid);
    confirmPaymentAction.mockResolvedValue({ confirmed: true });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toBeUndefined();
    expect(useCartStore.getState().carts).toEqual({
      "mallige-flowers": [{ productId: idOf("jasmine"), quantity: 1 }],
    });
    expect(checkoutKey("kesari-oven")).not.toBe(keyBefore);
  });

  it("has our server check Razorpay's proof, and keeps what was ordered for the screen", async () => {
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue(razorpayPaid);
    confirmPaymentAction.mockResolvedValue({ confirmed: true });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(confirmPaymentAction).toHaveBeenCalledWith({
      orderId: "o1",
      razorpayOrderId: "order_Fake1",
      razorpayPaymentId: "pay_Fake1",
      signature: "f".repeat(64),
    });
    // The cart is emptied, so the screen keeps its own copy: the lines that
    // were ordered (not the sold-out cake), the server's total, the address.
    expect(result.current.paid).toEqual({
      order: saved.order,
      status: "paid",
      lines: [
        {
          productId: idOf("ladi-pav"),
          name: "Ladi pav (6 pcs)",
          quantity: 2,
        },
        {
          productId: idOf("milk-bread"),
          name: "Milk bread, 400 g",
          quantity: 1,
        },
      ],
      customer,
    });
  });

  // Authorised is not paid. The window's "paid" used to empty the cart and
  // say "Payment received" whatever the check said, the check failing too.
  describe("until Razorpay captures the payment", () => {
    it.each([
      [
        "authorised, not captured",
        () => Promise.resolve({ confirmed: false, reason: "not_captured" }),
      ],
      [
        "the check can't be reached",
        () => Promise.reject(new Error("offline")),
      ],
    ])(
      "says on its way and keeps the cart and key when %s",
      async (_, answer) => {
        act(() =>
          useCartStore.setState({
            carts: {
              "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
            },
          }),
        );
        placeOrderAction.mockResolvedValue(saved);
        payWithRazorpay.mockResolvedValue(razorpayPaid);
        confirmPaymentAction.mockImplementation(answer);
        const result = setup();
        const keyBefore = checkoutKey("kesari-oven");

        await act(() => result.current.onSubmit(customer));

        expect(result.current.paid?.status).toBe("pending");
        expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);
        expect(checkoutKey("kesari-oven")).toBe(keyBefore);
        // Its status is watched until the capture or a failure.
        expect(settle.token).toBe("t1");
      },
    );

    it("empties the cart and says successful once the capture lands", async () => {
      act(() =>
        useCartStore.setState({
          carts: {
            "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
          },
        }),
      );
      placeOrderAction.mockResolvedValue(saved);
      payWithRazorpay.mockResolvedValue(razorpayPaid);
      confirmPaymentAction.mockResolvedValue({
        confirmed: false,
        reason: "not_captured",
      });
      const result = setup();
      const keyBefore = checkoutKey("kesari-oven");
      await act(() => result.current.onSubmit(customer));

      act(() => settle.onSettled("paid"));

      expect(result.current.paid?.status).toBe("paid");
      expect(useCartStore.getState().carts["kesari-oven"]).toBeUndefined();
      expect(checkoutKey("kesari-oven")).not.toBe(keyBefore);
      // Nothing left to watch.
      expect(settle.token).toBeNull();
    });

    it("says it failed, keeps the cart, and goes back to the form on Try again", async () => {
      act(() =>
        useCartStore.setState({
          carts: {
            "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
          },
        }),
      );
      placeOrderAction.mockResolvedValue(saved);
      payWithRazorpay.mockResolvedValue(razorpayPaid);
      confirmPaymentAction.mockResolvedValue({
        confirmed: false,
        reason: "not_captured",
      });
      const result = setup();
      await act(() => result.current.onSubmit(customer));

      act(() => settle.onSettled("failed"));
      expect(result.current.paid?.status).toBe("failed");
      expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);

      act(() => result.current.retry());
      expect(result.current.paid).toBeNull();
    });
  });

  it.each([
    [
      "the window is closed without paying",
      "dismissed",
      "Payment not finished. Your order is saved: tap Pay to try again.",
    ],
    [
      "the window can't load",
      "unavailable",
      "The payment window didn’t open. Check your connection and tap Pay again; your order is saved.",
    ],
  ])("keeps the cart and the key when %s", async (_, ending, message) => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ productId: idOf("ladi-pav"), quantity: 2 }],
        },
      }),
    );
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue({ kind: ending });
    const result = setup();
    const keyBefore = checkoutKey("kesari-oven");

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message,
    });
    expect(result.current.paid).toBeNull();
    expect(useCartStore.getState().carts["kesari-oven"]).toHaveLength(1);
    expect(checkoutKey("kesari-oven")).toBe(keyBefore);
    // No window is open any more: the server may replace the order at once
    // (a changed cart) instead of waiting for the window's time to run out.
    expect(releasePaymentWindowAction).toHaveBeenCalledWith(
      saved.payment.windowId,
    );
  });

  it("keeps going when telling the server the window closed fails", async () => {
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue({ kind: "dismissed" });
    releasePaymentWindowAction.mockRejectedValueOnce(new Error("offline"));
    const result = setup();

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "Payment not finished. Your order is saved: tap Pay to try again.",
    });
  });

  it("doesn't release the window of a payment that went through", async () => {
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue(razorpayPaid);
    confirmPaymentAction.mockResolvedValue({ confirmed: true });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(releasePaymentWindowAction).not.toHaveBeenCalled();
  });

  it("shows an order that's already paid without opening the window", async () => {
    placeOrderAction.mockResolvedValue({ ...saved, payment: { kind: "paid" } });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(payWithRazorpay).not.toHaveBeenCalled();
    // The database (or Razorpay's capture) already says paid: no check.
    expect(confirmPaymentAction).not.toHaveBeenCalled();
    expect(result.current.paid).toMatchObject({
      order: saved.order,
      status: "paid",
    });
  });

  // Next.js hides the checkout when the shopper leaves it and
  // shows it again, state and all, for the next cart.
  it("forgets the paid order when its page is hidden and shown again", async () => {
    let mode: "visible" | "hidden" = "visible";
    const page = renderHook(
      () =>
        usePlaceOrder({ shop: "kesari-oven", shopName: "Kesari Oven", view }),
      {
        wrapper: ({ children }) => (
          <IntlProvider>
            <Activity mode={mode}>{children}</Activity>
          </IntlProvider>
        ),
      },
    );
    placeOrderAction.mockResolvedValue({ ...saved, payment: { kind: "paid" } });
    await act(() => page.result.current.onSubmit(customer));
    expect(page.result.current.paid).not.toBeNull();

    mode = "hidden";
    page.rerender();
    mode = "visible";
    page.rerender();

    expect(page.result.current.paid).toBeNull();
  });

  // After a reload the success screen is gone and the cart empty.
  it("keeps the paid order's page for this tab, to lead back to it", async () => {
    const viewToken = "0123456789abcdef0123456789abcdef";
    placeOrderAction.mockResolvedValue({
      ...saved,
      order: { ...saved.order, viewToken },
      payment: { kind: "paid" },
    });
    const result = setup();
    expect(lastOrderToken("kesari-oven")).toBeNull();

    await act(() => result.current.onSubmit(customer));

    expect(lastOrderToken("kesari-oven")).toBe(viewToken);
  });

  it("says the order is safe when its payment can't start", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "payment_unavailable",
    });
    const result = setup();

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "Payment couldn’t start just now. Try again in a minute: you won’t be charged twice.",
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("names what sold out and refreshes the page's catalogue", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "sold_out",
      productIds: [idOf("ladi-pav"), idOf("milk-bread")],
    });
    const result = setup();

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toEqual({
      message:
        "Ladi pav (6 pcs) and Milk bread, 400 g sold out a moment ago. Remove them from your cart, then place the order again.",
    });
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("still makes sense when the page doesn't know the product", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "unknown_product",
      productIds: [idOf("old-rusk")],
    });
    const result = setup();

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toEqual({
      message:
        "Something in your cart is no longer sold here. Remove it from your cart, then place the order again.",
    });
  });

  it("passes the server's field messages to the form", async () => {
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "invalid_customer",
      fieldErrors: {
        street: "Enter your street and area.",
        pinCode: "Enter a 6-digit PIN code, like 580021.",
      },
    });
    const result = setup();

    const outcome = await act(() => result.current.onSubmit(customer));

    // Each address field keeps its own message, for its own field.
    expect(outcome).toEqual({
      fieldErrors: {
        street: "Enter your street and area.",
        pinCode: "Enter a 6-digit PIN code, like 580021.",
      },
    });
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says the order wasn't sent when the call itself fails", async () => {
    placeOrderAction.mockRejectedValue(new TypeError("Failed to fetch"));
    const result = setup();

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(outcome).toEqual({
      message:
        "Your order wasn’t sent. Check your connection and try again; your cart is saved.",
    });
    expect(result.current.paid).toBeNull();
  });
});
