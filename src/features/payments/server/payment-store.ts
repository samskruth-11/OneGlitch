import "server-only";

// The payments table as startPayment needs it, through the admin client
// (service_role: select and insert on payments, Step 26). Saving uses
// "on conflict (order_id) do nothing": payments.order_id is unique (Step
// 28b), so a row another request saved first is kept, and startPayment
// reads it back. Any database error throws; startPayment turns a throw
// into "unavailable". Only the operation and the error code are logged.
import type { createAdminClient } from "@/lib/supabase/admin";
import type { PaymentStore } from "../start-payment";

type AdminClient = ReturnType<typeof createAdminClient>;

function failed(operation: string, code: string): never {
  console.error(`payments: ${operation} failed (${code})`);
  throw new Error(`payments: ${operation} failed (${code})`);
}

export function supabasePaymentStore(supabase: AdminClient): PaymentStore {
  return {
    async find(orderId) {
      const { data, error } = await supabase
        .from("payments")
        .select("razorpay_order_id, amount_paise, status, capture_minutes")
        .eq("order_id", orderId)
        .maybeSingle();
      if (error) failed("find", error.code);
      return data
        ? {
            razorpayOrderId: data.razorpay_order_id,
            amountPaise: data.amount_paise,
            status: data.status,
            captureMinutes: data.capture_minutes,
          }
        : null;
    },

    async save({ orderId, razorpayOrderId, amountPaise, captureMinutes }) {
      const { error } = await supabase.from("payments").upsert(
        {
          order_id: orderId,
          razorpay_order_id: razorpayOrderId,
          amount_paise: amountPaise,
          capture_minutes: captureMinutes,
        },
        { onConflict: "order_id", ignoreDuplicates: true },
      );
      if (error) failed("save", error.code);
    },
  };
}
