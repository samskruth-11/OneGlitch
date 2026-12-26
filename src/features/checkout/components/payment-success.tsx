"use client";

// PaymentSuccess: what the checkout shows once Razorpay's window says the
// payment went through (redesigned 11 Dec 2026). From the top:
// - By the payment's status (PaidOrder.status):
//     paid     a tick in the brand's soft accent, "Payment successful":
//              Razorpay has captured it.
//     pending  a clock in muted, "Payment on its way": the bank approved
//              it (authorised) and Razorpay hasn't captured it yet, or our
//              server couldn't check. Authorised is not paid, so it never
//              says received; the cart is kept, and the screen turns to
//              "paid" by itself when the capture lands (a polite live
//              region announces it).
//     failed   a cross, "Your payment didn't go through", and "Try again"
//              (onRetry: back to the form, the cart still there).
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
import { Check, Clock, X } from "lucide-react";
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
  /** After a failed payment: back to the form, the cart still there. */
  onRetry?: () => void;
};

const LOOK = {
  paid: {
    icon: <Check />,
    circle: "bg-brand-soft text-brand-soft-foreground",
    title: "successTitle",
    text: "successThanks",
  },
  pending: {
    icon: <Clock />,
    circle: "bg-muted text-muted-foreground",
    title: "pendingTitle",
    text: "pendingThanks",
  },
  failed: {
    icon: <X />,
    circle: "bg-muted text-muted-foreground",
    title: "failedTitle",
    text: "failedThanks",
  },
} as const;

export function PaymentSuccess({
  paid,
  shopName,
  shopHref,
  onRetry,
}: PaymentSuccessProps) {
  const t = useTranslations("Checkout");
  const heading = useRef<HTMLHeadingElement>(null);
  const orderTitle = useId();
  useEffect(() => heading.current?.focus(), []);
  const { order, status, lines, customer } = paid;
  const look = LOOK[status];

  return (
    <Card className="mx-auto w-full max-w-md gap-6 p-6">
      {/* Live: "on its way" turns to "successful" (or "didn't go through")
          by itself, and a screen reader hears it. */}
      <div
        aria-live="polite"
        className="flex flex-col items-center gap-3 text-center"
      >
        <div
          aria-hidden
          className={cn(
            "flex size-14 items-center justify-center rounded-full [&_svg]:size-7",
            look.circle,
          )}
        >
          {look.icon}
        </div>
        <CardTitle
          as="h2"
          ref={heading}
          tabIndex={-1}
          className="text-display-sm"
        >
          {t(look.title)}
        </CardTitle>
        {/* Holds the shopper's name: wraps like the name below. */}
        <p className="max-w-xs text-base text-body wrap-anywhere">
          {t(look.text, { name: customer.name, shop: shopName })}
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
              key={line.productId}
              className="flex items-baseline justify-between gap-3 py-2 text-base"
            >
              <span className="min-w-0 wrap-anywhere">{line.name}</span>
              <span className="whitespace-nowrap text-muted-foreground">
                {t("lineQuantity", { count: line.quantity })}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex items-baseline justify-between border-t pt-3">
          <span className="text-base font-medium">
            {t(status === "paid" ? "paidTotal" : "total")}
          </span>
          <Price paise={order.totalPaise} size="md" />
        </div>
      </section>

      <dl className="flex flex-col gap-4 text-base">
        <div className="flex flex-col gap-1">
          <dt className="text-sm text-muted-foreground">{t("deliveringTo")}</dt>
          {/* wrap-anywhere (overflow-wrap: anywhere) on both: a valid name
              or address line can be one long word. break-words wasn't
              enough here: it wraps only once the width is settled, and the
              boxes around this card size themselves to their longest word
              first, so the page still grew to fit it. */}
          <dd className="text-foreground wrap-anywhere">{customer.name}</dd>
          {/* Joined by the same function the server saved it with, so this
              is the address on the order: a line each (pre-line). */}
          <dd className="whitespace-pre-line text-body wrap-anywhere">
            {formatDeliveryAddress(customer)}
          </dd>
        </div>
        {status !== "failed" && (
          <div className="flex flex-col gap-1">
            <dt className="text-sm text-muted-foreground">{t("nextTitle")}</dt>
            <dd className="text-body">
              {t("nextText", {
                shop: shopName,
                phone: formatMobile(customer.phone),
              })}
            </dd>
          </div>
        )}
      </dl>

      <div className="flex flex-col gap-3">
        {status === "failed" ? (
          <Button size="lg" className="w-full" onClick={onRetry}>
            {t("tryAgain")}
          </Button>
        ) : (
          <Button asChild size="lg" className="w-full">
            <Link href={`${shopHref}/order/${order.viewToken}`}>
              {t("trackOrder")}
            </Link>
          </Button>
        )}
        <Button asChild variant="outline" size="lg" className="w-full">
          <Link href={shopHref}>{t("continueShopping")}</Link>
        </Button>
      </div>
    </Card>
  );
}
