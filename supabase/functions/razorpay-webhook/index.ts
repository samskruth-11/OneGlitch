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
//   Writes:  only through record_razorpay_event (one transaction per event,
//            which also queues the receipt in the email outbox), then
//            claim_emails / finish_email for that receipt (migration
//            email_outbox). The email-outbox function retries what fails.
// Not type-checked by the app's tsc (Deno globals, npm: imports): keep it
// this small. It's deployed with `supabase functions deploy razorpay-webhook
// --use-api`.
import { createClient } from "npm:@supabase/supabase-js@2";
import { deliver } from "../_shared/email/outbox.ts";
import { outboxDatabase } from "../_shared/email/outbox-db.ts";
import { sendWithResend } from "../_shared/email/resend.ts";
import { handleRazorpayWebhook, type RazorpayEvent } from "./handler.ts";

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
    // The capture time on a payment.captured event (migration order_paid_at).
    captured_at: event.occurredAt,
  });
  if (error) throw new Error(`record_razorpay_event failed (${error.code})`);
  return String(data);
}

// The receipt record_razorpay_event just queued, sent now. Without Resend's
// settings nothing is claimed: the sweep sends it once they're set.
async function sendReceiptNow(razorpayOrderId: string): Promise<void> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromAddress = Deno.env.get("RECEIPT_FROM_EMAIL");
  if (!apiKey || !fromAddress) {
    console.log(
      "razorpay-webhook: receipt left for the outbox (no Resend settings)",
    );
    return;
  }
  const client = database();
  const db = outboxDatabase((fn, args) => client.rpc(fn, args));
  const [email] = await db.claim(1, { razorpayOrderId, kind: "receipt" });
  if (!email) return;
  await deliver(email, {
    ...db,
    send: (message) => sendWithResend(apiKey, message),
    fromAddress,
  });
}

Deno.serve((request) =>
  handleRazorpayWebhook(request, {
    // Read on every request: a secret set in the dashboard applies at once.
    secret: Deno.env.get("RAZORPAY_WEBHOOK_SECRET"),
    recordEvent,
    sendReceiptNow,
  }),
);
