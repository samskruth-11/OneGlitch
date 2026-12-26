"use server";

// The server action the checkout calls right after Razorpay's window says
// "paid": confirmPaymentAction(proof) → confirmed (captured) or not. The
// steps are in confirmPayment (tested with fakes); this file only connects
// them to this server's Razorpay keys, the payments table (admin client,
// read only) and Razorpay's payment lookup.
//
// Next.js checks the request comes from this site's own origin. A made-up
// request is stopped by the signature check before any database call, so
// this needs no rate limit of its own. Logs name the reason, never the ids.
import "server-only";
import { razorpayKeys, type RazorpayKeys } from "@/lib/env/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { confirmPayment, type ConfirmPaymentResult } from "../confirm-payment";
import { supabasePaymentStore } from "./payment-store";
import { paymentSignatureMatches } from "./payment-signature";
import { fetchPaymentStatus } from "./razorpay-payment";

export async function confirmPaymentAction(
  proof: unknown,
): Promise<ConfirmPaymentResult> {
  let keys: RazorpayKeys | undefined;
  try {
    keys = razorpayKeys() ?? undefined;
  } catch (error) {
    // The message names the variable and the rule, never the value.
    console.error(`confirm payment: ${(error as Error).message}`);
  }
  if (!keys) return { confirmed: false, reason: "unavailable" };
  const { keySecret } = keys;

  const store = supabasePaymentStore(createAdminClient());
  const result = await confirmPayment(proof, {
    signatureMatches: (payment) => paymentSignatureMatches(payment, keySecret),
    findPayment: (orderId) => store.find(orderId),
    paymentStatus: (paymentId) => fetchPaymentStatus(paymentId, { keys }),
  });
  if (!result.confirmed) console.error(`confirm payment: ${result.reason}`);
  return result;
}
