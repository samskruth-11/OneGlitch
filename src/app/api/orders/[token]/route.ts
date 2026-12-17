// GET /api/orders/<view_token>: an order's current status, for the open order
// page to fetch after a "changed" signal (Step 30). The steps are in
// src/features/orders/ (loadOrderStatus, orderStatusResponse); this file
// only connects them to Next.js and the real database read.
//
// Outside [locale] on purpose: it's not a page, and src/proxy.ts skips /api.
// Dynamic (no "use cache"): every request reads the database.
import { loadOrderStatus } from "@/features/orders/load-order-status";
import { orderStatusResponse } from "@/features/orders/order-status-response";
import { readOrderStatus } from "@/features/orders/server/order-status-store";

export async function GET(
  _request: Request,
  { params }: RouteContext<"/api/orders/[token]">,
) {
  const { token } = await params;
  return orderStatusResponse(await loadOrderStatus(token, readOrderStatus));
}
