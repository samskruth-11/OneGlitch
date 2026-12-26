// The email outbox's sweep as a Supabase Edge Function (Deno). The request
// handling lives in handler.ts and the sending in ../_shared/email/outbox.ts
// (both tested with Vitest); this file only connects them.
//
//   URL:     https://<project-ref>.supabase.co/functions/v1/email-outbox
//   Caller:  pg_cron every minute, through pg_net, only while an email is due
//            (migration email_outbox_cron). It sends x-outbox-token, read
//            from Vault (email_outbox_token, made by that migration with
//            random bytes: nobody types or sees it).
//   Token:   JWT verification is off (supabase/config.jsonc): the token above
//            is the check, compared by the database (email_outbox_token_ok).
//   Secrets: RESEND_API_KEY and RECEIPT_FROM_EMAIL, the same as the webhook's.
//            SUPABASE_URL and SUPABASE_SECRET_KEYS come with every function.
//   Writes:  only through claim_emails and finish_email, and the daily
//            notice's claim_ops_notice and finish_ops_notice.
//   Also:    once a day the cleanup job makes the same request for the
//            daily notice (migration ops_notice; off until an address is
//            set in the database).
// Not type-checked by the app's tsc (Deno globals, npm: imports): keep it
// this small. Deployed with `supabase functions deploy email-outbox --use-api`.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  opsNoticeDatabase,
  sendOpsNotice,
} from "../_shared/email/ops-notice.ts";
import { sweep } from "../_shared/email/outbox.ts";
import { outboxDatabase } from "../_shared/email/outbox-db.ts";
import { sendWithResend } from "../_shared/email/resend.ts";
import { handleSweepRequest } from "./handler.ts";

function database() {
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  return createClient(Deno.env.get("SUPABASE_URL") ?? "", keys.default ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

Deno.serve((request) => {
  const client = database();
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromAddress = Deno.env.get("RECEIPT_FROM_EMAIL");
  return handleSweepRequest(request, {
    async checkToken(token) {
      const { data, error } = await client.rpc("email_outbox_token_ok", {
        candidate: token,
      });
      if (error)
        throw new Error(`email_outbox_token_ok failed (${error.code})`);
      return data === true;
    },
    sweep:
      apiKey && fromAddress
        ? () =>
            sweep({
              ...outboxDatabase((fn, args) => client.rpc(fn, args)),
              send: (message) => sendWithResend(apiKey, message),
              fromAddress,
            })
        : null,
    // Only reached after a sweep, so Resend is set up.
    notice: () =>
      sendOpsNotice({
        ...opsNoticeDatabase((fn, args) => client.rpc(fn, args)),
        send: (message) => sendWithResend(apiKey ?? "", message),
        fromAddress: fromAddress ?? "",
      }),
  });
});
