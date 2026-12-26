// StorefrontHeader: the bar at the top of every shop page: the app's name
// (a link to the home page), the theme menu and the cart.
//
// The app's name, not the shop's: it is the one way home that is always on
// screen. The shop's name is the heading of its first page, and the
// breadcrumb under this bar links back to it from the pages below.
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
import { site } from "@/config/site";
import { CartSheet } from "@/features/cart/components/cart-sheet";
import type { CartProduct } from "@/features/cart/cart-view";
import { ThemeMenu } from "@/features/theme/components/theme-menu";
import { SkipLink } from "./skip-link";

// Kept here too, where the shop and admin layouts already import it from.
export { MAIN_ID } from "./skip-link";

const headerClasses = "sticky top-0 z-40 border-b bg-background";
const rowClasses = "flex h-16 items-center justify-between gap-3";

type StorefrontHeaderProps = {
  /** The shop's name, for the cart's title. */
  shopName: string;
  /** The shop's slug, e.g. "kesari-oven": which cart the button shows. */
  shopSlug: string;
  /** The shop's products today, for the cart's names and prices. */
  cartProducts: CartProduct[];
  /** The shop's checkout page, for the cart's "Go to checkout". */
  checkoutHref: string;
};

/**
 * The app's name, linking home; the same in the bar and its skeleton. A
 * plain "/" like the footer's link: the skeleton renders before the URL is
 * known, so it can't wait for a language prefix.
 */
function HomeLink() {
  return (
    <Link href="/" className="rounded-sm font-display text-display-sm">
      {site.name}
    </Link>
  );
}

export function StorefrontHeader({
  shopName,
  shopSlug,
  cartProducts,
  checkoutHref,
}: StorefrontHeaderProps) {
  return (
    <header className={headerClasses}>
      <SkipLink />
      <Container className={rowClasses}>
        <HomeLink />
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

/**
 * While the shop loads: the same bar without the cart, which needs the
 * shop. The app's name is already there, so nothing moves after.
 */
export function StorefrontHeaderSkeleton() {
  return (
    <header className={headerClasses}>
      <Container className={rowClasses}>
        <HomeLink />
        <div className="-mr-2.5 flex shrink-0 items-center">
          <ThemeMenu />
          {/* Keep the cart's space. */}
          <div className="size-11" />
        </div>
      </Container>
    </header>
  );
}
