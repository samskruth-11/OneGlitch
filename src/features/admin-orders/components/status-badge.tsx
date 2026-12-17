"use client";

// An order's delivery status as a badge. Which badge each status wears is
// in ../status-badge-variant.ts, shared with the landing page's sample.
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import type { DeliveryStatus } from "../delivery-path";
import { STATUS_BADGE } from "../status-badge-variant";

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  const t = useTranslations("AdminOrders");
  return <Badge variant={STATUS_BADGE[status]}>{t(`status.${status}`)}</Badge>;
}
