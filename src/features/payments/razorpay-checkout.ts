// Razorpay Checkout in the browser: the payment window (Standard Checkout,
// Razorpay's integration steps, read 10 Dec 2026). checkout.js, from
// Razorpay's own CDN, defines window.Razorpay; `new Razorpay(options)
// .open()` shows the window, and its callbacks say how it ended.
//
// loadRazorpay adds the script once and waits for it, with a timeout, so a
// blocked or slow script ends in a message instead of a stuck button. The
// checkout page calls it early to warm it up.
//
// payWithRazorpay opens the window and resolves when it ends:
//   paid         the handler ran, with Razorpay's ids and signature. That's
//                the browser's word only: the page has our server check the
//                signature (confirmPaymentAction) before saying "successful",
//                and the webhook (Step 29) is what marks the order paid.
//   dismissed    the shopper closed the window without paying.
//   unavailable  the script couldn't load, or the window threw on opening.
// A failed attempt inside the window isn't an ending: Razorpay shows it and
// lets the shopper try again there, on the same Razorpay order.
// The shopper's name and mobile are passed as `prefill`, so they don't type
// them again; Razorpay needs the mobile for UPI anyway. `timeout` (seconds,
// Standard Checkout's option, read 24 Dec 2026) closes the window when the
// server's hold on the cart's order ends; Razorpay's docs warn a background
// tab can pause that timer, which the server's 15-minute margin covers in
// part (DECISIONS 2026-12-24, "One checkout per cart").

export const CHECKOUT_SCRIPT_URL =
  "https://checkout.razorpay.com/v1/checkout.js";
export const SCRIPT_TIMEOUT_MS = 15_000;

type RazorpayOptions = {
  key: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  order_id: string;
  prefill: { name: string; contact: string };
  /** Seconds until the window can't be used any more (Checkout's option). */
  timeout: number;
  handler: (response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }) => void;
  modal: { ondismiss: () => void };
};

export type RazorpayConstructor = new (options: RazorpayOptions) => {
  open(): void;
};

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let loading: Promise<RazorpayConstructor> | null = null;

export function loadRazorpay(
  timeoutMs = SCRIPT_TIMEOUT_MS,
): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT_URL;
    script.async = true;
    const timer = setTimeout(() => fail("timed out"), timeoutMs);
    // A failed load can be tried again: the tag goes and so does the promise.
    function fail(why: string) {
      clearTimeout(timer);
      script.remove();
      loading = null;
      reject(new Error(`Razorpay Checkout didn't load (${why})`));
    }
    script.onload = () => {
      clearTimeout(timer);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail("no Razorpay");
    };
    script.onerror = () => fail("blocked or offline");
    document.head.append(script);
  });
  return loading;
}

export type PaymentDetails = {
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  /** Shown at the top of the window: the shop's name. */
  shopName: string;
  /** One line under it, in the page's language. */
  description: string;
  customer: { name: string; phone: string };
  /**
   * How long the window may stay open, in seconds: the server's number
   * (PAYMENT_WINDOW_SECONDS). The server keeps the cart's order from being
   * replaced for that long, so the window must not outlive it.
   */
  timeoutSeconds: number;
};

export type PaymentEnding =
  | {
      kind: "paid";
      razorpayOrderId: string;
      razorpayPaymentId: string;
      signature: string;
    }
  | { kind: "dismissed" }
  | { kind: "unavailable" };

export async function payWithRazorpay(
  details: PaymentDetails,
  load: () => Promise<RazorpayConstructor> = loadRazorpay,
): Promise<PaymentEnding> {
  let Razorpay: RazorpayConstructor;
  try {
    Razorpay = await load();
  } catch {
    return { kind: "unavailable" };
  }
  return new Promise((resolve) => {
    // Razorpay's code is someone else's: if making or opening the window
    // throws, that's "unavailable" (a message, tap Pay again), not a tap
    // that ends in silence with an unhandled rejection.
    try {
      new Razorpay({
        key: details.keyId,
        amount: details.amountPaise,
        currency: "INR",
        name: details.shopName,
        description: details.description,
        order_id: details.razorpayOrderId,
        prefill: {
          name: details.customer.name,
          contact: `+91${details.customer.phone}`,
        },
        timeout: details.timeoutSeconds,
        handler: (response) =>
          resolve({
            kind: "paid",
            razorpayOrderId: response.razorpay_order_id,
            razorpayPaymentId: response.razorpay_payment_id,
            signature: response.razorpay_signature,
          }),
        modal: { ondismiss: () => resolve({ kind: "dismissed" }) },
      }).open();
    } catch {
      resolve({ kind: "unavailable" });
    }
  });
}
