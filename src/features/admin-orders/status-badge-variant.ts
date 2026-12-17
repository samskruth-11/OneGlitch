// Which badge each delivery status wears: "New" stands out (brand), the
// steps in between are soft, finished orders are quiet. One list, read by
// the orders board (StatusBadge) and the landing page's try-it board, so
// the sample can't drift from the product. A plain module (no "use
// client"): the landing page reads it on the server too.
import type { BadgeProps } from "@/components/ui/badge";
import type { DeliveryStatus } from "./delivery-path";

export const STATUS_BADGE: Record<DeliveryStatus, BadgeProps["variant"]> = {
  placed: "brand",
  confirmed: "brand-soft",
  packed: "brand-soft",
  out_for_delivery: "brand-soft",
  delivered: "neutral",
  cancelled: "outline",
};
