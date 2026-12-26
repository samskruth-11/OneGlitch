"use server";

// paymentOutcomeAction(orderId) → "paid" | "pending" | "failed": where an
// order's payment stands across all its attempts (payment-outcome.ts), for
// the checkout's "Payment on its way" screen. The steps are in
// paymentOutcome (tested with fakes); this connects them to the payments
// table (admin client, read only) and Razorpay with this server's keys.
//
// Only the order's own page asks, with the order id it was given (random,
// not guessable from anything shown); the answer is one word, nothing
// about the shopper. Next.js checks the request comes from this site.
import "server-only";
import { z } from "zod";
import { razorpayKeys } from "@/lib/env/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { type PaymentOutcome, paymentOutcome } from "../payment-outcome";
import { supabasePaymentStore } from "./payment-store";
import { fetchOrderPayments } from "./razorpay-payments";

export async function paymentOutcomeAction(
  orderId: unknown,
): Promise<PaymentOutcome> {
  const id = z.uuid().safeParse(orderId);
  if (!id.success) return "pending";
  let keys;
  try {
    keys = razorpayKeys();
  } catch {
    keys = null;
  }
  if (!keys) return "pending";
  const store = supabasePaymentStore(createAdminClient());
  return paymentOutcome(id.data, {
    findPayment: (order) => store.find(order),
    fetchOrderPayments: (row) =>
      fetchOrderPayments(row.razorpayOrderId, {
        keys,
        captureMinutes: row.captureMinutes,
      }),
  });
}
