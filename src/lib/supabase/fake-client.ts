// For tests only: a fake Supabase client that records each query's calls
// (filters, order, limit, head) and answers like PostgREST would. Used by
// the orders board's tests and the catalogue's batch reads.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export type Call = [method: string, args: unknown[]];
export type Answer = { data?: unknown; count?: number | null; error?: unknown };

/**
 * A client whose `from()` returns a chainable builder: every method records
 * itself and returns the builder; awaiting it answers with `rows` (a query
 * for rows) or `head` (a count-only query, `head: true`).
 */
export function fakeClient(answers: {
  rows: (calls: Call[]) => Answer;
  head: (calls: Call[]) => Answer;
  /**
   * Does the browser hold a session? (default: yes.) "unknown": it has
   * none to show and an error, because renewing it failed just now.
   */
  signedIn?: boolean | "unknown";
}) {
  const queries: { head: boolean; calls: Call[] }[] = [];
  const from = (table: string) => {
    const query = { head: false, calls: [["from", [table]]] as Call[] };
    queries.push(query);
    const builder: Record<string, unknown> = new Proxy(
      {},
      {
        get(_target, name: string) {
          if (name === "then") {
            const answer = query.head
              ? answers.head(query.calls)
              : answers.rows(query.calls);
            return (ok: (v: Answer) => unknown) =>
              Promise.resolve({
                data: null,
                count: null,
                error: null,
                ...answer,
              }).then(ok);
          }
          return (...args: unknown[]) => {
            const options = args[1] as { head?: boolean } | undefined;
            if (name === "select" && options?.head) query.head = true;
            query.calls.push([name, args]);
            return builder;
          };
        },
      },
    );
    return builder;
  };
  // A stand-in for the Supabase client: from(), and the browser's session.
  const auth = {
    getSession: async () => ({
      data: {
        session:
          answers.signedIn === undefined || answers.signedIn === true
            ? {}
            : null,
      },
      error: answers.signedIn === "unknown" ? { status: 503 } : null,
    }),
  };
  const client = { from, auth } as unknown as SupabaseClient<Database>;
  return { client, queries };
}

/** Did one of `calls` call `method` with (at least) these first arguments? */
export const has = (calls: Call[], method: string, ...args: unknown[]) =>
  calls.some(([m, a]) => m === method && args.every((v, i) => a[i] === v));
