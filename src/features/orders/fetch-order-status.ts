// One read of an order's status from our server's route
// (GET /api/orders/<token>, no-store), checked with the shared schema. Its
// own module so the checkout can ask for a status (use-payment-settled.ts)
// without loading the live order page's Realtime code.
import { type OrderStatus, orderStatusSchema } from "./order-status";

/** The status; throws on anything but a good answer. */
export async function fetchOrderStatus(token: string): Promise<OrderStatus> {
  const response = await fetch(`/api/orders/${token}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`order status: HTTP ${response.status}`);
  return orderStatusSchema.parse(await response.json());
}
