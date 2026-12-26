import "server-only";

// The order database as runCheckout needs it (OrderDatabase), through the
// admin client (service_role; it may only call these functions and read
// the order tables). Each method is one database call:
//   allowCheckout      allow_checkout (rate limit, commits on its own)
//   placeOrder         place_order (the cart's checkout; an outcome row, or
//                      a refusal raised on purpose: SQLSTATE P0001)
//   findOrder          an order's page token and its lines by product id
//   closeCheckout      close_checkout (after Razorpay said nothing can land)
//   openPaymentWindow  open_payment_window (a window handed to a browser)
// Unexpected database errors log only the function and the error code,
// never the arguments (a name, a phone and an address), and throw; the
// callers turn a throw into "unavailable".
import type { createAdminClient } from "@/lib/supabase/admin";
import type { OrderDatabase } from "../place-order";

type AdminClient = ReturnType<typeof createAdminClient>;

/** SQLSTATE of `raise exception` without an errcode: refusals on purpose. */
const RAISED_ON_PURPOSE = "P0001";

function failed(fn: string, code: string): never {
  console.error(`checkout: ${fn} failed (${code})`);
  throw new Error(`${fn} failed (${code})`);
}

export function supabaseOrderDatabase(supabase: AdminClient): OrderDatabase {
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

    async placeOrder(request, skipOrderIds) {
      const { data, error } = await supabase
        .rpc("place_order", {
          cart_key: request.checkoutKey,
          shop_slug: request.shop,
          customer_name: request.customer.name,
          customer_phone: request.customer.phone,
          customer_email: request.customer.email,
          delivery_address: request.customer.address,
          lines: request.lines.map((line) => ({
            product_id: line.productId,
            quantity: line.quantity,
          })),
          skip_order_ids: [...skipOrderIds],
        })
        .single();
      if (error) {
        if (error.code !== RAISED_ON_PURPOSE) failed("place_order", error.code);
        return {
          outcome: null,
          refusal: { message: error.message, details: error.details },
        };
      }
      // The generated type marks every column non-null; most are null for
      // some outcomes (migration place_order).
      return {
        outcome: {
          outcome: data.outcome,
          orderId: data.order_id,
          viewToken: data.view_token ?? null,
          totalPaise: data.total_paise ?? null,
          razorpayOrderId: data.razorpay_order_id ?? null,
          samePhone: data.same_phone === true,
          ownCart: data.own_cart !== false,
          captureMinutes: data.capture_minutes ?? null,
        },
        refusal: null,
      };
    },

    async findOrder(orderId) {
      const { data, error } = await supabase
        .from("orders")
        .select("view_token, order_items(product_id, qty)")
        .eq("id", orderId)
        .maybeSingle();
      if (error) failed("find order", error.code);
      if (!data) return null;
      return {
        viewToken: data.view_token,
        // A deleted product's line has no id; it can't be in a cart either.
        lines: data.order_items.flatMap((item) =>
          item.product_id
            ? [{ productId: item.product_id, quantity: item.qty }]
            : [],
        ),
      };
    },

    async closeCheckout(orderId) {
      const { data, error } = await supabase.rpc("close_checkout", {
        order_id: orderId,
      });
      if (error) failed("close_checkout", error.code);
      return data === true;
    },

    async openPaymentWindow(orderId, seconds) {
      const { data, error } = await supabase.rpc("open_payment_window", {
        order_id: orderId,
        seconds,
      });
      if (error) failed("open_payment_window", error.code);
      return data ?? null;
    },
  };
}
