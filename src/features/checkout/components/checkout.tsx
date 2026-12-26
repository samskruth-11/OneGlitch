"use client";

// Checkout: CheckoutView connected to the cart and the server. Thin on
// purpose: every state's look is in CheckoutView (with stories); this only
// reads the cart and wires the order call.
//
// Hydration, in order (SPEC §7, hard part 5):
//   1. The server renders the skeleton, and the empty state hidden by CSS:
//      the cart lives in the browser's localStorage, so the server can't
//      know what's in it.
//   2. Before the first paint, an inline script (empty-cart-script.ts)
//      looks: if this shop's cart is surely empty, CSS shows the empty state
//      instead of the skeleton. A shopper with a cart sees the skeleton,
//      never "Your cart is empty".
//   3. React hydrates with the same HTML (useHydrated is false and the cart
//      store reads as empty), so nothing mismatches.
//   4. Right after, useHydrated turns true and the store has the saved
//      cart: the skeleton goes, and CheckoutView shows the summary and form,
//      on the same grid. An empty cart keeps the elements it already had, so
//      a keyboard user already on "Back to the shop" stays there.
import { useEffect, useMemo } from "react";
import { useTranslations } from "next-intl";
import { cartView, type CartProduct } from "@/features/cart/cart-view";
import { useAdoptLegacyCart, useCartLines } from "@/features/cart/use-cart";
import { loadRazorpay } from "@/features/payments/razorpay-checkout";
import { useHydrated } from "@/lib/use-hydrated";
import { emptyCartScript } from "../empty-cart-script";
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
  // A cart saved by slug (before 24 Dec 2026) becomes ids here too.
  useAdoptLegacyCart(shopSlug, products);
  const view = useMemo(() => cartView(lines, products), [lines, products]);
  const { onSubmit, paid, alreadyPaid, retry } = usePlaceOrder({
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

  // Read after hydration only (sessionStorage is the browser's), and only
  // where it's shown: beside "Your cart is empty".
  const lastToken =
    hydrated && view.lines.length === 0 ? lastOrderToken(shopSlug) : null;
  return (
    <div className={className}>
      {!hydrated && (
        <>
          <script
            dangerouslySetInnerHTML={{ __html: emptyCartScript(shopSlug) }}
          />
          <div className="in-data-[cart=empty]:hidden">
            <CheckoutSkeleton label={t("loading")} />
          </div>
        </>
      )}
      <div
        className={hydrated ? undefined : "hidden in-data-[cart=empty]:block"}
      >
        <CheckoutView
          view={view}
          shopName={shopName}
          shopHref={shopHref}
          onSubmit={onSubmit}
          paid={paid}
          onRetry={retry}
          lastOrderHref={lastToken && `${shopHref}/order/${lastToken}`}
          alreadyPaidHref={
            alreadyPaid && `${shopHref}/order/${alreadyPaid.viewToken}`
          }
        />
      </div>
    </div>
  );
}
