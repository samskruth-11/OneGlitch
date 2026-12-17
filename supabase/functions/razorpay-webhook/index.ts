// The Razorpay webhook as a Supabase Edge Function (Deno). The request
// handling lives in handler.ts (tested with Vitest); this file only
// connects it to its secret and to the database.
//
//   URL:     https://<project-ref>.supabase.co/functions/v1/razorpay-webhook
//   Token:   JWT verification is off (supabase/config.jsonc): Razorpay can't
//            send a Supabase token; handler.ts checks Razorpay's signature.
//   Secrets: RAZORPAY_WEBHOOK_SECRET, set by hand in Supabase's Edge
//            Function secrets (the same value as in Razorpay's webhook
//            settings). SUPABASE_URL and SUPABASE_SECRET_KEYS (a JSON map of
//            the project's sb_secret_ keys) come with every function.
//            RESEND_API_KEY and RECEIPT_FROM_EMAIL (the receipt's sender
//            address), also set by hand.
//   Writes:  only through record_razorpay_event (migration
//            record_razorpay_event): one transaction per event; and the
//            receipt's sent mark through mark_receipt_sent (migration
//            receipt_sent).
// Not type-checked by the app's tsc (Deno globals, npm: imports): keep it
// this small. It's deployed with `supabase functions deploy razorpay-webhook
// --use-api`.
import { createClient } from "npm:@supabase/supabase-js@2";
import { handleRazorpayWebhook, type RazorpayEvent } from "./handler.ts";
import { type EmailMessage, sendWithResend } from "./resend.ts";
import { type ReceiptToSend, sendReceipt } from "./send-receipt.ts";

function database() {
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", keys.default ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function recordEvent(event: RazorpayEvent): Promise<string> {
  const { data, error } = await database().rpc("record_razorpay_event", {
    event_id: event.eventId,
    event_type: event.type,
    razorpay_order_id: event.razorpayOrderId,
    razorpay_payment_id: event.razorpayPaymentId,
    amount_paise: event.amountPaise,
  });
  if (error) throw new Error(`record_razorpay_event failed (${error.code})`);
  return String(data);
}

async function findReceipt(
  razorpayOrderId: string,
): Promise<ReceiptToSend | null> {
  const { data, error } = await database().rpc("receipt_for", {
    razorpay_order_id: razorpayOrderId,
  });
  if (error) throw new Error(`receipt_for failed (${error.code})`);
  // Our own function's JSON, shaped like ReceiptToSend (receipt_sent.checks).
  return (data as ReceiptToSend | null) ?? null;
}

async function markSent(razorpayOrderId: string): Promise<void> {
  const { error } = await database().rpc("mark_receipt_sent", {
    razorpay_order_id: razorpayOrderId,
  });
  if (error) throw new Error(`mark_receipt_sent failed (${error.code})`);
}

function send(message: EmailMessage) {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) {
    return Promise.resolve({ status: "retry", code: "no_api_key" } as const);
  }
  return sendWithResend(apiKey, message);
}

Deno.serve((request) =>
  handleRazorpayWebhook(request, {
    // Read on every request: a secret set in the dashboard applies at once.
    secret: Deno.env.get("RAZORPAY_WEBHOOK_SECRET"),
    recordEvent,
    sendReceipt: (razorpayOrderId) =>
      sendReceipt(razorpayOrderId, {
        findReceipt,
        send,
        markSent,
        fromAddress: Deno.env.get("RECEIPT_FROM_EMAIL"),
      }),
  }),
);
