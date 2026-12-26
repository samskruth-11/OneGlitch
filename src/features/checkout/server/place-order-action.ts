"use server";

// The checkout's server actions.
//   placeOrderAction(request) → CheckoutResult: the cart's checkout and how
//     to pay for it. The steps are in runCheckout, placeOrder and
//     startPayment (tested with fakes); this only connects them to the
//     real database through the admin client (order-database.ts), to
//     Razorpay with this server's keys, and reads the visitor's IP.
//   releasePaymentWindowAction(windowId): the page says the shopper closed
//     Razorpay's window, so the cart's order may be replaced at once
//     instead of when the window's time runs out. Only the browser it was
//     handed to has the id (random); a wrong or old one changes nothing.
//
// Next.js checks that a server action's request comes from this site's own
// origin, which stops other sites posting to it. Every value from the
// browser is checked again before any database call.
import "server-only";
import { headers } from "next/headers";
import { z } from "zod";
import { razorpayKeys, type RazorpayKeys } from "@/lib/env/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabasePaymentStore } from "@/features/payments/server/payment-store";
import { createRazorpayOrder } from "@/features/payments/server/razorpay";
import { fetchOrderPayments } from "@/features/payments/server/razorpay-payments";
import { clientIpFromHeaders } from "../client-ip";
import { type CheckoutResult, runCheckout } from "../run-checkout";
import { supabaseOrderDatabase } from "./order-database";

export async function placeOrderAction(
  request: unknown,
): Promise<CheckoutResult> {
  const ip = clientIpFromHeaders(await headers());
  const supabase = createAdminClient();
  const keys = keysOrNull();
  return runCheckout(request, ip, {
    orders: supabaseOrderDatabase(supabase),
    payments: keys && {
      keyId: keys.keyId,
      store: supabasePaymentStore(supabase),
      createRazorpayOrder: (input) => createRazorpayOrder(input, { keys }),
      fetchOrderPayments: (id, captureMinutes) =>
        fetchOrderPayments(id, { keys, captureMinutes }),
    },
  });
}

export async function releasePaymentWindowAction(
  windowId: unknown,
): Promise<void> {
  const id = z.uuid().safeParse(windowId);
  if (!id.success) return;
  const { error } = await createAdminClient().rpc("close_payment_window", {
    window_id: id.data,
  });
  // The window's own time limit still ends it; only the code is logged.
  if (error)
    console.error(`checkout: close_payment_window failed (${error.code})`);
}

/** This server's Razorpay keys, or null (missing or wrong: logged). */
function keysOrNull(): RazorpayKeys | null {
  try {
    const keys = razorpayKeys();
    if (!keys) console.error("checkout: Razorpay keys are not set");
    return keys ?? null;
  } catch (error) {
    // The message names the variable and the rule, never the value.
    console.error(`checkout: ${(error as Error).message}`);
    return null;
  }
}
