import "server-only";

// The real read behind loadOrderStatus: order_status(view_token) through the
// admin client (service_role is the only role allowed to call it; migration
// 20261211153000_order_status). A database error throws, and loadOrderStatus
// turns that into "unavailable"; only the error code is logged.
import { createAdminClient } from "@/lib/supabase/admin";
import type { ReadOrderStatus } from "../load-order-status";

export const readOrderStatus: ReadOrderStatus = async (viewToken) => {
  const { data, error } = await createAdminClient().rpc("order_status", {
    view_token: viewToken,
  });
  if (error) {
    console.error(`order status: order_status failed (${error.code})`);
    throw new Error(`order_status failed (${error.code})`);
  }
  return data;
};
