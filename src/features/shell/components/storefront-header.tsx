// StorefrontHeader: the bar at the top of every shop page: the shop's name
// (a link back to its first page), the theme menu and the cart.
//
// A Server Component: only ThemeMenu and CartSheet are Client Components,
// so the name and layout ship as HTML with no JavaScript.
//
// Sticky with a solid background and a hairline, so the cart is one tap
// away however far the shopper scrolls. Not translucent with a blur: that
// look is one of the template tells we listed (design/stitch-brief.md), and
// a blur repaints on every scroll frame, which cheap phones feel.
//
// The first thing in it is the SkipLink ("Skip to content"), hidden until a
// keyboard user tabs to it, so they don't pass the header's controls on
// every page.
import Link from "next/link";
import { Container } from "@/components/ui/container";
import { Skeleton } from "@/components/ui/skeleton";
import { CartSheet } from "@/features/cart/components/cart-sheet";
import type { CartProduct } from "@/features/cart/cart-view";
import { ThemeMenu } from "@/features/theme/components/theme-menu";
import { SkipLink } from "./skip-link";

// Kept here too, where the shop and admin layouts already import it from.
export { MAIN_ID } from "./skip-link";

const headerClasses = "sticky top-0 z-40 border-b bg-background";
const rowClasses = "flex h-16 items-center justify-between gap-3";

type StorefrontHeaderProps = {
  shopName: string;
  /** The shop's slug, e.g. "kesari-oven": which cart the button shows. */
  shopSlug: string;
  /** The shop's first page, e.g. "/store/kesari-oven". */
  shopHref: string;
  /** The shop's products today, for the cart's names and prices. */
  cartProducts: CartProduct[];
  /** The shop's checkout page, for the cart's "Go to checkout". */
  checkoutHref: string;
};

export function StorefrontHeader({
  shopName,
  shopSlug,
  shopHref,
  cartProducts,
  checkoutHref,
}: StorefrontHeaderProps) {
  return (
    <header className={headerClasses}>
      <SkipLink />
      <Container className={rowClasses}>
        <Link
          href={shopHref}
          // min-w-0 + truncate: a long name ends in "…" instead of pushing
          // the buttons off a 360px screen.
          className="min-w-0 truncate rounded-sm font-display text-display-sm"
        >
          {shopName}
        </Link>
        {/* -mr-2.5: the icons' 44px targets reach into the margin, so the
            bag lines up with the content edge, not the button's edge. */}
        <div className="-mr-2.5 flex shrink-0 items-center">
          <ThemeMenu />
          <CartSheet
            shopName={shopName}
            shopSlug={shopSlug}
            products={cartProducts}
            checkoutHref={checkoutHref}
          />
        </div>
      </Container>
    </header>
  );
}

/** While the shop's name loads: the same bar, so nothing moves after. */
export function StorefrontHeaderSkeleton() {
  return (
    <header className={headerClasses}>
      <Container className={rowClasses}>
        <Skeleton className="h-6 w-40" />
        <div className="-mr-2.5 flex shrink-0 items-center">
          <ThemeMenu />
          {/* The cart needs the shop; keep its space. */}
          <div className="size-11" />
        </div>
      </Container>
    </header>
  );
}
