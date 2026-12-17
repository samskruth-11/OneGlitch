// fetchBoardPage against a fake Supabase client that records each query's
// calls (filters, range, head) and answers like PostgREST would.
import { describe, expect, it, vi } from "vitest";
import { SessionEnded, fetchBoardPage, moveDelivery } from "./orders-api";

type Call = [method: string, args: unknown[]];
type Answer = { data?: unknown; count?: number | null; error?: unknown };

/**
 * A client whose `from()` returns a chainable builder: every method records
 * itself and returns the builder; awaiting it answers with `rows` (the
 * page's query) or `head` (a count-only query, `head: true`).
 */
function fakeClient(answers: {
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
  const client = { from, auth } as unknown as Parameters<
    typeof fetchBoardPage
  >[0];
  return { client, queries };
}

const shopId = "11111111-1111-4111-8111-111111111111";
const pin = "2026-12-14T06:00:00.000Z";
const has = (calls: Call[], method: string, ...args: unknown[]) =>
  calls.some(([m, a]) => m === method && args.every((v, i) => a[i] === v));

describe("fetchBoardPage", () => {
  it("past the last page, counts only orders up to the pin", async () => {
    // 100 orders up to the pin, 1 placed after it: 10 pinned pages.
    const { client, queries } = fakeClient({
      rows: () => ({ error: { code: "PGRST103" } }),
      head: (calls) => ({
        count: has(calls, "gt", "created_at", pin)
          ? 1
          : has(calls, "lte", "created_at", pin)
            ? 100
            : 101,
      }),
    });

    const page = await fetchBoardPage(client, shopId, { page: 12, asOf: pin });

    // "Go to page 10", not 11 (which would be past the end again).
    expect(page).toEqual({ orders: [], total: 100, newer: 1 });
    expect(queries.filter((q) => q.head)).toHaveLength(2);
  });

  it("on page 1, past the end, counts every paid order", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "PGRST103" } }),
      head: (calls) => ({ count: has(calls, "lte") ? -1 : 0 }),
    });
    expect(
      await fetchBoardPage(client, shopId, { page: 1, asOf: null }),
    ).toEqual({ orders: [], total: 0, newer: 0 });
  });

  it("reads a pinned page with its count in one request", async () => {
    const { client, queries } = fakeClient({
      rows: () => ({ data: [], count: 100 }),
      head: () => ({ count: 1 }),
    });
    const page = await fetchBoardPage(client, shopId, { page: 3, asOf: pin });

    expect(page).toEqual({ orders: [], total: 100, newer: 1 });
    const rows = queries.find((q) => !q.head)!.calls;
    expect(has(rows, "lte", "created_at", pin)).toBe(true);
    expect(has(rows, "range", 20, 29)).toBe(true);
  });

  // The receipt's email address is no business of the board.
  it("doesn't ask for the customer's email", async () => {
    const { client, queries } = fakeClient({
      rows: () => ({ data: [], count: 0 }),
      head: () => ({ count: 0 }),
    });
    await fetchBoardPage(client, shopId, { page: 1, asOf: null });

    const select = queries[0]!.calls.find(([m]) => m === "select")!;
    expect(select[1][0]).toContain("customer_phone");
    expect(select[1][0]).not.toContain("email");
  });

  // A read TanStack Query has dropped should stop, not run on.
  it("ties every request of a read to the signal it's given", async () => {
    const { client, queries } = fakeClient({
      rows: () => ({ data: [], count: 100 }),
      head: () => ({ count: 1 }),
    });
    const { signal } = new AbortController();
    await fetchBoardPage(client, shopId, { page: 3, asOf: pin }, signal);

    expect(queries).toHaveLength(2);
    for (const query of queries)
      expect(has(query.calls, "abortSignal", signal)).toBe(true);
  });

  it("reports a failed read by its code only", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "42501", message: "Asha Rao…" } }),
      head: () => ({ count: 0 }),
    });
    await expect(
      fetchBoardPage(client, shopId, { page: 1, asOf: null }),
    ).rejects.toThrow("orders read failed (42501)");
  });

  // Only with no session: the test above is the same refusal
  // for a signed-in owner, and stays an ordinary failure.
  it.each(["42501", "PGRST301", "PGRST303"])(
    "says the session ended when a read is refused (%s) and nobody is signed in",
    async (code) => {
      const { client } = fakeClient({
        rows: () => ({ error: { code } }),
        head: () => ({ count: 0 }),
        signedIn: false,
      });
      await expect(
        fetchBoardPage(client, shopId, { page: 1, asOf: null }),
      ).rejects.toBeInstanceOf(SessionEnded);
    },
  );

  // Found in a code review: on a pinned page a second request
  // counts newer orders. Signed out, it fails too, with no code (a HEAD
  // request has no body), and its throw used to win.
  it("says the session ended on a pinned page too, where the count fails as well", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "42501" } }),
      head: () => ({ error: { message: "" } }),
      signedIn: false,
    });
    await expect(
      fetchBoardPage(client, shopId, { page: 3, asOf: pin }),
    ).rejects.toBeInstanceOf(SessionEnded);
  });

  it("still reports a failed count when the rows were read", async () => {
    const { client } = fakeClient({
      rows: () => ({ data: [], count: 100 }),
      head: () => ({ error: { code: "57014" } }),
    });
    await expect(
      fetchBoardPage(client, shopId, { page: 3, asOf: pin }),
    ).rejects.toThrow("orders count failed (57014)");
  });

  // Renewing the session failed for a passing reason (the network): that
  // isn't "signed out", and must stay a failure the board retries.
  it("doesn't call it the session's end when the session can't be read", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "42501" } }),
      head: () => ({ count: 0 }),
      signedIn: "unknown",
    });
    await expect(
      fetchBoardPage(client, shopId, { page: 1, asOf: null }),
    ).rejects.toThrow("orders read failed (42501)");
  });

  it("doesn't blame the session for other failures while signed out", async () => {
    const { client } = fakeClient({
      rows: () => ({ error: { code: "57014" } }),
      head: () => ({ count: 0 }),
      signedIn: false,
    });
    await expect(
      fetchBoardPage(client, shopId, { page: 1, asOf: null }),
    ).rejects.toThrow("orders read failed (57014)");
  });
});

describe("moveDelivery", () => {
  // A stalled move used to freeze the board on "Saving…".
  it("has a time limit; a move that got no answer counts as failed", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const { client, queries } = fakeClient({
      // What supabase-js answers when its request is aborted.
      rows: () => ({ error: { code: "", message: "AbortError" } }),
      head: () => ({ count: 0 }),
    });

    const result = await moveDelivery(client, "o1", "placed", "confirmed");

    expect(result).toEqual({ ok: false, reason: "failed" });
    const limit = queries[0]!.calls.find(([m]) => m === "abortSignal");
    expect(limit?.[1][0]).toBeInstanceOf(AbortSignal);
    logged.mockRestore();
  });
});
