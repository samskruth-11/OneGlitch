"use client";

// OrderStatusView: the order page's content (Step 30), from props only, so
// every state has a story. LiveOrderStatus connects it to the live hook.
//
// From the top:
// - The reference and when it was placed, then the heading and one line on
//   what's happening ("On its way to you"). Both sit in a polite live
//   region, so a screen reader hears the new status when it changes.
// - How fresh it is: "Connecting…", "Live: this page updates by itself", or
//   "Last checked 6:41 pm" with "Check now" while not connected, and a
//   "Couldn't check" line (the old status stays) when a fetch failed.
// - The six steps (OrderProgress); not for a cancelled, refunded or
//   replaced order or a failed payment, which have nothing to follow.
// - The order, as on the payment-done screen: lines with "× 2" and the total
//   ("Paid" once paid, "Refunded" once refunded). Nothing personal: the
//   link can be forwarded.
// - "Back to {shop}", so the page isn't a dead end.
// Times are in IST, Indian style (shopTime), on the server and in the
// browser alike. The placed time is rendered on the server too; its line
// has suppressHydrationWarning because Node's and a browser's date data can
// differ in a space ("6:34 pm" with a normal or a narrow space), which would
// otherwise be reported as a mismatch. The other times only appear after
// the browser has connected, so they're never rendered on the server.
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { localize } from "@/features/catalog/catalogue";
import { Price } from "@/features/catalog/components/price";
import { orderReference } from "@/features/checkout/order-reference";
import { cn } from "@/lib/cn";
import { type OrderStatus, orderProgress } from "../order-status";
import { shopTime } from "../shop-time";
import type { Connection } from "../use-live-order-status";
import { OrderProgress } from "./order-progress";

export type OrderStatusViewProps = {
  status: OrderStatus;
  /** The shop's page, with the language prefix (built on the server). */
  shopHref: string;
  connection: Connection;
  updateFailed: boolean;
  checking: boolean;
  /** When the status shown was read (milliseconds since 1970). */
  checkedAt: number;
  onCheckNow: () => void;
};

export function OrderStatusView({
  status,
  shopHref,
  connection,
  updateFailed,
  checking,
  checkedAt,
  onCheckNow,
}: OrderStatusViewProps) {
  const t = useTranslations("Order");
  const locale = useLocale();
  const orderTitle = useId();
  const shop = status.shop.name;
  const time = (value: string | number, withDay = false) =>
    shopTime(value, locale, { withDay });

  const progress = orderProgress(status);
  const headline =
    progress.kind !== "progress"
      ? progress.kind
      : progress.current === "placed"
        ? "confirmingPayment"
        : progress.current;

  return (
    <div className="mx-auto flex w-full max-w-lg flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p
          suppressHydrationWarning
          className="text-sm text-muted-foreground tabular-nums"
        >
          {t("reference", { reference: orderReference(status.orderId) })}
          {" · "}
          {t("placedAt", { time: time(status.placedAt, true) })}
        </p>
        <div
          aria-live="polite"
          aria-atomic="true"
          className="flex flex-col gap-2"
        >
          <h1 className="font-display text-display-md text-foreground">
            {t(`headline.${headline}`, { shop })}
          </h1>
          <p className="text-base text-body">
            {t(`detail.${headline}`, { shop })}
          </p>
        </div>
        <div
          role="status"
          className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm"
        >
          {updateFailed ? (
            <p className="flex items-center gap-2 text-destructive">
              <AlertCircle aria-hidden className="size-4 shrink-0" />
              {t("updateFailed", { time: time(checkedAt) })}
            </p>
          ) : (
            <p className="flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden
                className={cn(
                  "size-2 shrink-0 rounded-full",
                  connection === "live"
                    ? "bg-brand"
                    : "border border-input bg-transparent",
                )}
              />
              {connection === "live"
                ? t("live")
                : connection === "connecting"
                  ? t("connecting")
                  : t("checkedAt", { time: time(checkedAt) })}
            </p>
          )}
          {(updateFailed || connection === "offline") && (
            <Button variant="outline" onClick={onCheckNow} disabled={checking}>
              {checking ? t("checking") : t("checkNow")}
            </Button>
          )}
        </div>
      </div>

      {progress.kind === "progress" && (
        <Card className="p-6">
          <h2 className="sr-only">{t("stepsTitle")}</h2>
          <OrderProgress progress={progress} />
        </Card>
      )}

      <section
        aria-labelledby={orderTitle}
        className="rounded-md bg-muted px-4 py-3"
      >
        <h2 id={orderTitle} className="text-base font-medium">
          {t("summaryTitle")}
        </h2>
        <ul role="list" className="mt-1 divide-y divide-border">
          {status.lines.map((line, index) => (
            <li
              key={index}
              className="flex items-baseline justify-between gap-3 py-2 text-base"
            >
              <span className="min-w-0">{localize(line.name, locale)}</span>
              <span className="whitespace-nowrap text-muted-foreground">
                {t("lineQuantity", { count: line.quantity })}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex items-baseline justify-between border-t pt-3">
          <span className="text-base font-medium">
            {t(
              status.refund
                ? "refundedTotal"
                : status.payment === "paid"
                  ? "paidTotal"
                  : "total",
            )}
          </span>
          <Price paise={status.totalPaise} size="md" />
        </div>
      </section>

      <Button asChild size="lg" className="w-full">
        <Link href={shopHref}>{t("backToShop", { shop })}</Link>
      </Button>
    </div>
  );
}
