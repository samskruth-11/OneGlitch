import { Activity } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useCartStore } from "@/features/cart/cart-store";
import { cartView } from "@/features/cart/cart-view";
import { bakeryProducts, cartProduct } from "@/features/cart/test-fixtures";
import { IntlProvider } from "@/features/i18n/test-utils";
import { checkoutKey } from "./checkout-key";
import { lastOrderToken } from "./last-order";
import { usePlaceOrder } from "./use-place-order";

// The real actions run on the server (headers, the admin client, the
// Razorpay secret); the router needs Next.js; Razorpay's window needs
// Razorpay. All four are replaced with fakes that record calls.
const { placeOrderAction, confirmPaymentAction, refresh, payWithRazorpay } =
  vi.hoisted(() => ({
    placeOrderAction: vi.fn(),
    confirmPaymentAction: vi.fn(),
    refresh: vi.fn(),
    payWithRazorpay: vi.fn(),
  }));
vi.mock("./server/place-order-action", () => ({ placeOrderAction }));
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
    { slug: "ladi-pav", quantity: 2 },
    { slug: "plum-cake", quantity: 1 },
    { slug: "milk-bread", quantity: 1 },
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
  confirmPaymentAction.mockReset();
  refresh.mockReset();
  payWithRazorpay.mockReset();
  sessionStorage.clear();
  localStorage.clear(); // the checkout key
  act(() => useCartStore.setState({ carts: {} }));
});

/**
 * A saved order whose payment is ready to open in Razorpay's window. Its
 * total is the view's (2 × ₹40 + ₹45.50): the page opens the window only
 * for the amount its Pay button showed.
 */
const saved = {
  ok: true,
  order: { orderId: "o1", viewToken: "t1", totalPaise: 12550 },
  payment: {
    kind: "pay",
    keyId: "rzp_test_FakeKey0123",
    razorpayOrderId: "order_Fake1",
    amountPaise: 12550,
  },
};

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
      lines: [
        { slug: "ladi-pav", quantity: 2 },
        { slug: "milk-bread", quantity: 1 },
      ],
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

  it("starts a new key once when the old one placed a different order", async () => {
    placeOrderAction
      .mockResolvedValueOnce({ ok: false, reason: "checkout_key_reused" })
      .mockResolvedValueOnce({
        ok: true,
        order: { orderId: "o2", viewToken: "t2", totalPaise: 8000 },
        payment: { kind: "paid" },
      });
    const result = setup();

    const outcome = await act(() => result.current.onSubmit(customer));

    expect(sentKeys()).toHaveLength(2);
    const [old, fresh] = sentKeys();
    expect(fresh).not.toBe(old);
    expect(outcome).toBeUndefined();
    expect(result.current.paid?.order.orderId).toBe("o2");
  });

  // The shopper approved an earlier payment and this page never
  // heard; they changed something and tapped Pay again.
  it("shows the order already paid for, and starts no second order or payment", async () => {
    const viewToken = "0123456789abcdef0123456789abcdef";
    act(() =>
      useCartStore.setState({
        carts: { "kesari-oven": [{ slug: "ladi-pav", quantity: 3 }] },
      }),
    );
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "already_paid",
      viewToken,
      lines: [{ slug: "ladi-pav", quantity: 3 }],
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
            { slug: "ladi-pav", quantity: 3 },
            { slug: "milk-bread", quantity: 1 },
          ],
        },
      }),
    );
    placeOrderAction.mockResolvedValue({
      ok: false,
      reason: "already_paid",
      viewToken: "0123456789abcdef0123456789abcdef",
      lines: [{ slug: "ladi-pav", quantity: 2 }],
    });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(useCartStore.getState().carts["kesari-oven"]).toEqual([
      { slug: "ladi-pav", quantity: 1 },
      { slug: "milk-bread", quantity: 1 },
    ]);
  });

  // An order takes at most 50 different items.
  // A 51-item cart was sent anyway, refused as "invalid_cart", and the
  // shopper was told the shop's list had changed and to try again, which
  // could never work. Now the page says the real reason and sends nothing.
  it("says an order holds at most 50 different items, and sends nothing", async () => {
    const lines = Array.from({ length: 51 }, (_, i) => ({
      slug: `item-${i + 1}`,
      quantity: 1,
    }));
    const big = cartView(
      lines,
      lines.map(({ slug }) => cartProduct({ slug })),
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
        carts: { "kesari-oven": [{ slug: "ladi-pav", quantity: 3 }] },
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
  it("doesn't open the window for a total the shopper wasn't shown", async () => {
    placeOrderAction.mockResolvedValue({
      ...saved,
      order: { ...saved.order, totalPaise: 13000 },
      payment: { ...saved.payment, amountPaise: 13000 },
    });
    const result = setup();

    expect(await act(() => result.current.onSubmit(customer))).toEqual({
      message:
        "A price changed while you were ordering: the total is now ₹130. Check your order, then tap Pay again. Nothing has been charged.",
    });
    expect(payWithRazorpay).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledOnce();
    expect(result.current.paid).toBeNull();

    // The refresh didn't bring the new price (this view still says ₹125.50:
    // a cached catalogue that missed the change). Told once is enough: the
    // next tap, for the amount they were told, opens the window. Otherwise
    // they could never pay (found in a code review).
    payWithRazorpay.mockResolvedValue({ kind: "dismissed" });
    await act(() => result.current.onSubmit(customer));
    expect(payWithRazorpay).toHaveBeenCalledWith(
      expect.objectContaining({ amountPaise: 13000 }),
    );
    expect(refresh).toHaveBeenCalledOnce();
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
    });
  });

  it("once paid: empties the shop's cart and starts a new key for next time", async () => {
    act(() =>
      useCartStore.setState({
        carts: {
          "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }],
          "mallige-flowers": [{ slug: "jasmine", quantity: 1 }],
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
      "mallige-flowers": [{ slug: "jasmine", quantity: 1 }],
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
      confirmed: true,
      lines: [
        { slug: "ladi-pav", name: "Ladi pav (6 pcs)", quantity: 2 },
        { slug: "milk-bread", name: "Milk bread, 400 g", quantity: 1 },
      ],
      customer,
    });
  });

  it.each([
    ["the check says no", () => Promise.resolve({ confirmed: false })],
    ["the check can't be reached", () => Promise.reject(new Error("offline"))],
  ])("still shows the order, unconfirmed, when %s", async (_, answer) => {
    placeOrderAction.mockResolvedValue(saved);
    payWithRazorpay.mockResolvedValue(razorpayPaid);
    confirmPaymentAction.mockImplementation(answer);
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    // Razorpay took the money, so the cart is still emptied; the webhook
    // has the final word on the order.
    expect(result.current.paid?.confirmed).toBe(false);
    expect(useCartStore.getState().carts["kesari-oven"]).toBeUndefined();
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
        carts: { "kesari-oven": [{ slug: "ladi-pav", quantity: 2 }] },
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
  });

  it("shows an order that's already paid without opening the window", async () => {
    placeOrderAction.mockResolvedValue({ ...saved, payment: { kind: "paid" } });
    const result = setup();

    await act(() => result.current.onSubmit(customer));

    expect(payWithRazorpay).not.toHaveBeenCalled();
    // The database already says paid (the webhook): nothing to check.
    expect(confirmPaymentAction).not.toHaveBeenCalled();
    expect(result.current.paid).toMatchObject({
      order: saved.order,
      confirmed: true,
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
      slugs: ["ladi-pav", "milk-bread"],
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
      slugs: ["old-rusk"],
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
