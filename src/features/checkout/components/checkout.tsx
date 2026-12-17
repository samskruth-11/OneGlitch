"use client";

// Checkout: CheckoutView connected to the cart and the server. Thin on
// purpose: every state's look is in CheckoutView (with stories); this only
// reads the cart and wires the order call.
//
// Hydration, in order (SPEC §7, hard part 5):
//   1. The server renders the skeleton: the cart lives in the browser's
//      localStorage, so the server can't know what's in it.
//   2. React hydrates with the same skeleton (useHydrated is false and the
//      cart store reads as empty), so the HTML matches: no error, and no
//      "Your cart is empty" flashing before the saved cart loads.
//   3. Right after, useHydrated turns true and the store has the saved
//      cart: the summary and form (or the empty state) replace the skeleton
//      on the same grid.
import { useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { cartView, type CartProduct } from "@/features/cart/cart-view";
import { useCartLines } from "@/features/cart/use-cart";
import { loadRazorpay } from "@/features/payments/razorpay-checkout";
import { useHydrated } from "@/lib/use-hydrated";
import { lastOrderToken } from "../last-order";
import { usePlaceOrder } from "../use-place-order";
import { CheckoutSkeleton } from "./checkout-skeleton";
import { CheckoutView } from "./checkout-view";

type CheckoutProps = {
  shopSlug: string;
  shopName: string;
  shopHref: string;
  /** The shop's products today (toCartProducts), for names and prices. */
  products: readonly CartProduct[];
  className?: string;
};

export function Checkout({
  shopSlug,
  shopName,
  shopHref,
  products,
  className,
}: CheckoutProps) {
  const t = useTranslations("Checkout");
  const hydrated = useHydrated();
  const lines = useCartLines(shopSlug);
  const view = useMemo(() => cartView(lines, products), [lines, products]);
  const { onSubmit, paid, alreadyPaid } = usePlaceOrder({
    shop: shopSlug,
    shopName,
    view,
  });

  // Fetch Razorpay's script while the shopper fills in the form, so the
  // window opens at once on Pay. A failed load is tried again on Pay.
  const canPay = view.orderableCount > 0;
  useEffect(() => {
    if (canPay) loadRazorpay().catch(() => {});
  }, [canPay]);

  if (!hydrated) {
    return <CheckoutSkeleton label={t("loading")} className={className} />;
  }
  // Read after hydration only (sessionStorage is the browser's), and only
  // where it's shown: beside "Your cart is empty".
  const lastToken = view.lines.length === 0 ? lastOrderToken(shopSlug) : null;
  return (
    <div className={className}>
      <CheckoutView
        view={view}
        shopName={shopName}
        shopHref={shopHref}
        onSubmit={onSubmit}
        paid={paid}
        lastOrderHref={lastToken && `${shopHref}/order/${lastToken}`}
        alreadyPaidHref={
          alreadyPaid && `${shopHref}/order/${alreadyPaid.viewToken}`
        }
      />
    </div>
  );
}
