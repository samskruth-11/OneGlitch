"use client";

// Waiting for a payment to settle after Razorpay's window said it went
// through but our server couldn't confirm a capture yet (authorised, or the
// check itself failed). Authorised is not paid: Razorpay captures it within
// a few seconds, or, rarely, refunds it.
//
// In order:
//   1. While `order` is set, read the order's status (fetch-order-status.ts,
//      our database) every SETTLE_POLL_MS. Paid → onSettled("paid").
//   2. The database's "failed" is one attempt's: the webhook writes it when
//      an attempt fails, while another attempt on the same Razorpay order
//      may be authorised and about to be captured. So it never decides a
//      failure. When the database says "failed", and every ASK_EVERY reads
//      anyway (a webhook can be late), our server asks Razorpay about all
//      the attempts (paymentOutcomeAction): paid → "paid"; failed only when
//      nothing on the order can still be captured; otherwise keep waiting.
//   3. After SETTLE_GIVE_UP_MS (Razorpay's capture window and a margin) it
//      asks Razorpay once more and stops; if that can't decide either, the
//      screen keeps saying the payment is on its way, with the order's page.
//   4. Clearing `order` (paid, failed, or the page hidden) stops it.
import { useEffect, useRef } from "react";
import { fetchOrderStatus } from "@/features/orders/fetch-order-status";
import type { OrderStatus } from "@/features/orders/order-status";
import type { PaymentOutcome } from "@/features/payments/payment-outcome";
import { paymentOutcomeAction } from "@/features/payments/server/payment-outcome-action";

export const SETTLE_POLL_MS = 4_000;
export const SETTLE_GIVE_UP_MS = 15 * 60 * 1000;
/** Ask Razorpay every this many reads even if the database says nothing. */
export const ASK_EVERY = 5;

export type Settled = "paid" | "failed";

/**
 * Pure: what a read decides. The database settles only "paid"; a failure
 * is only Razorpay's answer across all attempts.
 */
export function settledAs(
  database: OrderStatus["payment"] | null,
  razorpay: PaymentOutcome | null,
): Settled | null {
  if (database === "paid" || razorpay === "paid") return "paid";
  return razorpay === "failed" ? "failed" : null;
}

type Deps = {
  fetchStatus: (token: string) => Promise<OrderStatus>;
  askOutcome: (orderId: string) => Promise<PaymentOutcome>;
  pollMs: number;
  giveUpMs: number;
};

const realDeps: Deps = {
  fetchStatus: fetchOrderStatus,
  askOutcome: paymentOutcomeAction,
  pollMs: SETTLE_POLL_MS,
  giveUpMs: SETTLE_GIVE_UP_MS,
};

type Watched = { viewToken: string; orderId: string };

export function usePaymentSettled(
  order: Watched | null,
  onSettled: (how: Settled) => void,
  deps: Deps = realDeps,
) {
  // The latest callback, without restarting the loop when it changes.
  const latest = useRef(onSettled);
  useEffect(() => {
    latest.current = onSettled;
  });

  const token = order?.viewToken ?? null;
  const orderId = order?.orderId ?? null;
  const { fetchStatus, askOutcome, pollMs, giveUpMs } = deps;
  useEffect(() => {
    if (!token || !orderId) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reads = 0;
    const startedAt = Date.now();

    async function check() {
      reads += 1;
      const status = await fetchStatus(token!).catch(() => null);
      const last = Date.now() - startedAt >= giveUpMs;
      const ask =
        status?.payment !== "paid" &&
        (status?.payment === "failed" || reads % ASK_EVERY === 0 || last);
      const asked = ask ? await askOutcome(orderId!).catch(() => null) : null;
      if (stopped) return;
      const how = settledAs(status?.payment ?? null, asked);
      if (how) latest.current(how);
      else if (!last) timer = setTimeout(check, pollMs);
    }
    timer = setTimeout(check, pollMs);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [token, orderId, fetchStatus, askOutcome, pollMs, giveUpMs]);
}
