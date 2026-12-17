"use server";

// The checkout's server action: the browser calls placeOrderAction(request)
// and gets a CheckoutResult back (the order and how to pay for it). The
// steps are in runCheckout, placeOrder and startPayment (tested with
// fakes); this file only connects them to the real database through the
// admin client, to Razorpay with this server's keys, and reads the
// visitor's IP.
//
// Next.js checks that a server action's request comes from this site's own
// origin, which stops other sites posting to it. Every value from the
// browser is checked again by placeOrder before any database call.
import "server-only";
import { headers } from "next/headers";
import { razorpayKeys, type RazorpayKeys } from "@/lib/env/razorpay";
import { createAdminClient } from "@/lib/supabase/admin";
import { supabasePaymentStore } from "@/features/payments/server/payment-store";
import { createRazorpayOrder } from "@/features/payments/server/razorpay";
import { fetchOrderPayments } from "@/features/payments/server/razorpay-payments";
import { clientIpFromHeaders } from "../client-ip";
import type { OrderDatabase } from "../place-order";
import { type CheckoutResult, runCheckout } from "../run-checkout";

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
      fetchOrderPayments: (id) => fetchOrderPayments(id, { keys }),
    },
  });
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

/** SQLSTATE of `raise exception` without an errcode: create_order's refusals. */
const RAISED_ON_PURPOSE = "P0001";

/**
 * Logs an unexpected database error and throws; placeOrder turns the throw
 * into "unavailable". Only the function and the error code are logged:
 * the arguments are a name, a phone and an address.
 */
function failed(fn: string, code: string): never {
  console.error(`checkout: ${fn} failed (${code})`);
  throw new Error(`${fn} failed (${code})`);
}

function supabaseOrderDatabase(
  supabase: ReturnType<typeof createAdminClient>,
): OrderDatabase {
  return {
    async allowCheckout(phone, ip) {
      const { data, error } = await supabase.rpc("allow_checkout", {
        customer_phone: phone,
        // The generated type says string, but the function accepts null and
        // then applies only the phone limit (checkout_rate_limit checks, 5).
        client_ip: ip as string,
      });
      if (error) failed("allow_checkout", error.code);
      return data === true;
    },

    async createOrder(request) {
      const { data, error } = await supabase
        .rpc("create_order", {
          checkout_key: request.checkoutKey,
          shop_slug: request.shop,
          customer_name: request.customer.name,
          customer_phone: request.customer.phone,
          customer_email: request.customer.email,
          delivery_address: request.customer.address,
          lines: request.lines,
        })
        .single();
      if (error) {
        if (error.code !== RAISED_ON_PURPOSE)
          failed("create_order", error.code);
        return {
          order: null,
          refusal: { message: error.message, details: error.details },
        };
      }
      return {
        order: {
          orderId: data.order_id,
          viewToken: data.view_token,
          totalPaise: data.total_paise,
        },
        refusal: null,
      };
    },

    async findOrder(orderId) {
      // One request: the order, its lines, and each line's product (for
      // the slug a cart knows it by; null once a product is deleted).
      const { data, error } = await supabase
        .from("orders")
        .select("view_token, order_items(qty, products(slug))")
        .eq("id", orderId)
        .maybeSingle();
      if (error) failed("find order", error.code);
      if (!data) return null;
      return {
        viewToken: data.view_token,
        lines: data.order_items.flatMap((item) =>
          item.products
            ? [{ slug: item.products.slug, quantity: item.qty }]
            : [],
        ),
      };
    },
  };
}
