"use server";

// The server action the checkout calls right after Razorpay's window says
// "paid": confirmPaymentAction(proof) → confirmed or not. The steps are in
// confirmPayment (tested with fakes); this file only connects them to this
// server's Razorpay secret and the payments table (admin client, read only).
//
// Next.js checks the request comes from this site's own origin. A made-up
// request is stopped by the signature check before any database call, so
// this needs no rate limit of its own. Logs name the reason, never the ids.
import "server-only";
import { razorpayKeys } from "@/lib/env/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { confirmPayment, type ConfirmPaymentResult } from "../confirm-payment";
import { supabasePaymentStore } from "./payment-store";
import { paymentSignatureMatches } from "./payment-signature";

export async function confirmPaymentAction(
  proof: unknown,
): Promise<ConfirmPaymentResult> {
  let keySecret: string | undefined;
  try {
    keySecret = razorpayKeys()?.keySecret;
  } catch (error) {
    // The message names the variable and the rule, never the value.
    console.error(`confirm payment: ${(error as Error).message}`);
  }
  if (!keySecret) return { confirmed: false, reason: "unavailable" };

  const store = supabasePaymentStore(createAdminClient());
  const result = await confirmPayment(proof, {
    signatureMatches: (payment) => paymentSignatureMatches(payment, keySecret),
    findPayment: (orderId) => store.find(orderId),
  });
  if (!result.confirmed) console.error(`confirm payment: ${result.reason}`);
  return result;
}
