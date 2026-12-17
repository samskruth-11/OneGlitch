// GET /api/orders/<token>'s answer, from loadOrderStatus's result: what the
// open order page fetches after a "changed" signal (useLiveOrderStatus).
//   found        → 200, the status as JSON
//   not found    → 404 (a malformed token too: the route doesn't say which)
//   unavailable  → 503; the page keeps the status it has and says so
// Never cached (no-store): it's live data, and the URL holds the order's key,
// which shouldn't sit in a shared cache. noindex keeps it out of search.
import type { OrderStatusResult } from "./load-order-status";

const HEADERS = { "cache-control": "no-store", "x-robots-tag": "noindex" };

export function orderStatusResponse(result: OrderStatusResult): Response {
  switch (result.kind) {
    case "found":
      return Response.json(result.status, { headers: HEADERS });
    case "not_found":
      return Response.json(
        { error: "not_found" },
        { status: 404, headers: HEADERS },
      );
    case "unavailable":
      return Response.json(
        { error: "unavailable" },
        { status: 503, headers: HEADERS },
      );
  }
}
