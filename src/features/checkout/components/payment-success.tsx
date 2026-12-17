"use client";

// PaymentSuccess: what the checkout shows once Razorpay's window says the
// payment went through (redesigned 11 Dec 2026). From the top:
// - A tick in the brand's soft accent and "Payment successful" when our
//   server has checked Razorpay's signature (confirmed); a clock in muted
//   and "Payment received… we're confirming it" when it couldn't yet.
//   Focus moves to the heading, because the form the shopper was in has
//   gone.
// - The order, like a receipt: the reference to quote, each line with its
//   quantity, and the server's total ("Paid" once confirmed). No per-line
//   prices: the page's copy of the lines is what the shopper saw, while the
//   total is the one the server charged, so they can't disagree here.
// - Where it's going and what happens next, so nobody wonders.
// - "Track your order" (primary: the live order page, Step 30), then
//   "Continue shopping" back to the shop, so the page isn't a dead end.
import { useEffect, useId, useRef } from "react";
import Link from "next/link";
import { Check, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Price } from "@/features/catalog/components/price";
import { cn } from "@/lib/cn";
import { formatMobile } from "@/lib/phone";
import { formatDeliveryAddress } from "../checkout-schema";
import { orderReference } from "../order-reference";
import type { PaidOrder } from "../use-place-order";

type PaymentSuccessProps = {
  paid: PaidOrder;
  shopName: string;
  /** The shop's page, with the language prefix (built on the server). */
  shopHref: string;
};

export function PaymentSuccess({
  paid,
  shopName,
  shopHref,
}: PaymentSuccessProps) {
  const t = useTranslations("Checkout");
  const heading = useRef<HTMLHeadingElement>(null);
  const orderTitle = useId();
  useEffect(() => heading.current?.focus(), []);
  const { order, confirmed, lines, customer } = paid;

  return (
    <Card className="mx-auto w-full max-w-md gap-6 p-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <div
          aria-hidden
          className={cn(
            "flex size-14 items-center justify-center rounded-full [&_svg]:size-7",
            confirmed
              ? "bg-brand-soft text-brand-soft-foreground"
              : "bg-muted text-muted-foreground",
          )}
        >
          {confirmed ? <Check /> : <Clock />}
        </div>
        <CardTitle
          as="h2"
          ref={heading}
          tabIndex={-1}
          className="text-display-sm"
        >
          {t(confirmed ? "successTitle" : "pendingTitle")}
        </CardTitle>
        <p className="max-w-xs text-base text-body">
          {t(confirmed ? "successThanks" : "pendingThanks", {
            name: customer.name,
            shop: shopName,
          })}
        </p>
      </div>

      <section
        aria-labelledby={orderTitle}
        className="rounded-md bg-muted px-4 py-3"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h3 id={orderTitle} className="text-base font-medium">
            {t("summaryTitle")}
          </h3>
          <span className="text-sm text-muted-foreground tabular-nums">
            {t("orderReference", { reference: orderReference(order.orderId) })}
          </span>
        </div>
        <ul role="list" className="mt-1 divide-y divide-border">
          {lines.map((line) => (
            <li
              key={line.slug}
              className="flex items-baseline justify-between gap-3 py-2 text-base"
            >
              <span className="min-w-0">{line.name}</span>
              <span className="whitespace-nowrap text-muted-foreground">
                {t("lineQuantity", { count: line.quantity })}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex items-baseline justify-between border-t pt-3">
          <span className="text-base font-medium">
            {t(confirmed ? "paidTotal" : "total")}
          </span>
          <Price paise={order.totalPaise} size="md" />
        </div>
      </section>

      <dl className="flex flex-col gap-4 text-base">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">{t("deliveringTo")}</dt>
          <dd className="text-foreground">{customer.name}</dd>
          {/* Joined by the same function the server saved it with, so this
              is the address on the order: a line each (pre-line). */}
          <dd className="whitespace-pre-line text-body">
            {formatDeliveryAddress(customer)}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">{t("nextTitle")}</dt>
          <dd className="text-body">
            {t("nextText", {
              shop: shopName,
              phone: formatMobile(customer.phone),
            })}
          </dd>
        </div>
      </dl>

      <div className="flex flex-col gap-3">
        <Button asChild size="lg" className="w-full">
          <Link href={`${shopHref}/order/${order.viewToken}`}>
            {t("trackOrder")}
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg" className="w-full">
          <Link href={shopHref}>{t("continueShopping")}</Link>
        </Button>
      </div>
    </Card>
  );
}
