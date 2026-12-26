"use client";

// CheckoutView: the checkout page's content, from props only (the cart's
// view, what a tap on Pay does, the paid order), so every state has a
// story. The connected version, Checkout, reads the cart and pays.
//
// States, in the order they're checked:
// - Paid: PaymentSuccess ("Payment successful" once Razorpay has captured
//   the payment, "Payment on its way" until then, "didn't go through" with
//   Try again if it failed), with the order, where it's going, and a way
//   back to the shop.
// - Already paid: the shopper tapped Pay for an order whose earlier payment
//   had gone through without this page hearing. No second payment: a tick,
//   what happened, and the way to that order. If the cart still holds
//   something (added after that payment), it says so.
// - Nothing to order: an empty cart, or only lines that can't be ordered
//   today (sold out, no longer sold). An EmptyState leads back to the shop,
//   and, for an empty cart in a tab that has just paid, to that order.
// - Otherwise: the summary and the delivery form, its button "Pay ₹X" with
//   the summary's total, on checkoutClasses' grid.
import Link from "next/link";
import { Check, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { CartView } from "@/features/cart/cart-view";
import { formatPaise } from "@/lib/money";
import type { Customer } from "../checkout-schema";
import type { PaidOrder } from "../use-place-order";
import { CheckoutForm, type CheckoutFormOutcome } from "./checkout-form";
import { checkoutClasses } from "./checkout-layout";
import { OrderSummary } from "./order-summary";
import { PaymentSuccess } from "./payment-success";

export type CheckoutViewProps = {
  view: CartView;
  shopName: string;
  /** The shop's page, with the language prefix (built on the server). */
  shopHref: string;
  onSubmit: (customer: Customer) => Promise<CheckoutFormOutcome | void>;
  /** The order, once Razorpay's window says it's paid. */
  paid: PaidOrder | null;
  /** After a failed payment: back to the form (usePlaceOrder's retry). */
  onRetry?: () => void;
  /**
   * The page of the last order paid in this tab, if any: offered when the
   * cart is empty (a reload after paying lands there).
   */
  lastOrderHref?: string | null;
  /**
   * The page of an order this checkout had already paid for without the
   * page hearing (use-place-order.ts, step 4b): shown instead of the form.
   */
  alreadyPaidHref?: string | null;
};

export function CheckoutView({
  view,
  shopName,
  shopHref,
  onSubmit,
  paid,
  onRetry,
  lastOrderHref = null,
  alreadyPaidHref = null,
}: CheckoutViewProps) {
  const t = useTranslations("Checkout");

  if (paid) {
    return (
      <PaymentSuccess
        paid={paid}
        shopName={shopName}
        shopHref={shopHref}
        onRetry={onRetry}
      />
    );
  }

  if (alreadyPaidHref) {
    return (
      // An alert: it replaces the form the shopper was in, so a screen
      // reader says what happened without being asked.
      <div role="alert">
        <EmptyState
          icon={<Check />}
          title={t("alreadyPaidTitle")}
          // That order's items have left the cart (use-place-order.ts,
          // step 4b); anything still in it was added after the payment.
          description={t(
            view.lines.length > 0
              ? "alreadyPaidLeftInCart"
              : "alreadyPaidDescription",
            { shop: shopName },
          )}
          action={
            <div className="flex flex-col items-center gap-3">
              <Button asChild>
                <Link href={alreadyPaidHref}>{t("trackOrder")}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={shopHref}>{t("continueShopping")}</Link>
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  if (view.orderableCount === 0) {
    const empty = view.lines.length === 0;
    return (
      <EmptyState
        icon={<ShoppingBag />}
        title={t(empty ? "emptyTitle" : "nothingOrderableTitle")}
        description={t(
          empty ? "emptyDescription" : "nothingOrderableDescription",
          { shop: shopName },
        )}
        action={
          <div className="flex flex-col items-center gap-3">
            {empty && lastOrderHref && (
              <Button asChild>
                <Link href={lastOrderHref}>{t("lastOrder")}</Link>
              </Button>
            )}
            <Button asChild variant="outline">
              <Link href={shopHref}>{t("backToShop")}</Link>
            </Button>
          </div>
        }
      />
    );
  }

  return (
    <div className={checkoutClasses.grid}>
      <OrderSummary view={view} className={checkoutClasses.summary} />
      <Card className={checkoutClasses.details}>
        <CardHeader>
          <CardTitle as="h2">{t("detailsTitle")}</CardTitle>
          <CardDescription>
            {t("detailsDescription", { shop: shopName })}
          </CardDescription>
        </CardHeader>
        <CheckoutForm
          onSubmit={onSubmit}
          submitLabel={t("pay", { total: formatPaise(view.subtotalPaise) })}
        />
      </Card>
    </div>
  );
}
