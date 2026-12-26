// The outbox's two database calls (claim_emails, finish_email), given any
// function that calls a Postgres function: index.ts passes supabase-js's
// rpc. Kept apart from outbox.ts so that file has no database shape in it,
// and free of npm imports so Vitest can test it.
import { type ClaimedEmail, EMAIL_KINDS, type OutboxDeps } from "./outbox.ts";

export type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { code?: string } | null }>;

export function outboxDatabase(rpc: Rpc): Pick<OutboxDeps, "claim" | "finish"> {
  return {
    async claim(max, only) {
      const { data, error } = await rpc("claim_emails", {
        max_count: max,
        for_razorpay_order: only?.razorpayOrderId ?? null,
        only_kind: only?.kind ?? null,
      });
      if (error) throw new Error(`claim_emails failed (${error.code})`);
      return toClaimed(data);
    },
    async finish(email, outcome, code, sentId) {
      const { error } = await rpc("finish_email", {
        outbox_id: email.id,
        claim: email.claimId,
        outcome,
        error_code: code ?? null,
        sent_id: sentId ?? null,
      });
      if (error) throw new Error(`finish_email failed (${error.code})`);
    },
  };
}

/** claim_emails' rows; a row of another shape is a bug, so it throws. */
export function toClaimed(data: unknown): ClaimedEmail[] {
  if (!Array.isArray(data)) throw new Error("claim_emails: not a list");
  return data.map((row: unknown) => {
    const r = (typeof row === "object" && row !== null ? row : {}) as Record<
      string,
      unknown
    >;
    const kind = EMAIL_KINDS.find((k) => k === r.kind);
    if (
      typeof r.id !== "string" ||
      !kind ||
      typeof r.claim_id !== "string" ||
      typeof r.attempts !== "number"
    ) {
      throw new Error("claim_emails: a row of another shape");
    }
    return {
      id: r.id,
      kind,
      claimId: r.claim_id,
      attempts: r.attempts,
      payload: r.payload ?? null,
    };
  });
}
