// The email-outbox function without its runtime: the request check, then
// one sweep of the outbox (../_shared/email/outbox.ts). index.ts passes the
// database calls and Resend. Called every minute by pg_cron through pg_net
// (migration email_outbox_cron), only while something is due.
//
// In order:
//   1. Only POST.
//   2. x-outbox-token must be 64 hex characters and match the token the cron
//      job reads from Vault (checkToken: the database function
//      email_outbox_token_ok compares their hashes). Missing or wrong → 401.
//      The token can only start a sweep, which sends nothing that isn't
//      already due, so a leaked token can't send anything new.
//   3. Resend not set up (no RESEND_API_KEY or RECEIPT_FROM_EMAIL) → 503,
//      and nothing is claimed, so no attempt is used up on a setting.
//   4. sweep() → 200 with the counts. A database error → 500; claimed rows
//      wait for their lease to run out and are tried again.
//   5. After a sweep that ran: notice(), the daily notice
//      (../_shared/email/ops-notice.ts). It sends nothing unless it is
//      switched on in the database and one is due; it never throws, and
//      its outcome is added to the answer. Once a day the cleanup job
//      makes this same request just for it (migration ops_notice).
// Logs: counts and outcome codes only.
import type { OpsNoticeResult } from "../_shared/email/ops-notice.ts";
import type { SweepCounts } from "../_shared/email/outbox.ts";

export const TOKEN_HEADER = "x-outbox-token";

export type SweepRequestDeps = {
  checkToken: (token: string) => Promise<boolean>;
  /** null when Resend isn't set up. */
  sweep: (() => Promise<SweepCounts>) | null;
  /** The daily notice, after the sweep. */
  notice: () => Promise<OpsNoticeResult>;
  log?: (line: string) => void;
};

export async function handleSweepRequest(
  request: Request,
  { checkToken, sweep, notice, log = console.log }: SweepRequestDeps,
): Promise<Response> {
  if (request.method !== "POST")
    return reply(405, { outcome: "method_not_allowed" });

  const token = request.headers.get(TOKEN_HEADER)?.toLowerCase();
  if (!token || !/^[0-9a-f]{64}$/.test(token)) {
    return reply(401, { outcome: "bad_token" });
  }
  let allowed: boolean;
  try {
    allowed = await checkToken(token);
  } catch {
    log("email-outbox: token not checked (database error)");
    return reply(500, { outcome: "error" });
  }
  if (!allowed) return reply(401, { outcome: "bad_token" });

  if (!sweep) {
    log("email-outbox: RESEND_API_KEY or RECEIPT_FROM_EMAIL is not set");
    return reply(503, { outcome: "not_configured" });
  }
  try {
    const counts = await sweep();
    log(`email-outbox: ${JSON.stringify(counts)}`);
    return reply(200, { outcome: "swept", ...counts, notice: await notice() });
  } catch {
    log("email-outbox: sweep stopped (database error)");
    return reply(500, { outcome: "error" });
  }
}

function reply(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status });
}
