// CartButton: the bag icon in the storefront header, with the number of
// items in the cart on a small clay badge. It opens the cart sheet (passed
// as `<SheetTrigger asChild>`), so it takes and forwards every button prop.
//
// Screen readers hear "Cart" or "Cart, 3 items": hidden text inside the
// button (`sr-only`), the same pattern as the Badge's counts (DECISIONS
// 2026-12-07, Badge). The icon and the badge are decorative.
//
// `count` is left out while it isn't known yet: the saved cart lives only in
// the browser, so the server renders no badge and the number appears after
// hydration (CartSheet passes the store's count).
//
// `bump` replays a small swell on the badge: each new value remounts the
// badge (it's the element's key), which restarts its animation. CartSheet
// raises it when something is added. "Reduce motion" turns it off (the
// global rule in globals.css).
import { ShoppingBag } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, type ButtonProps } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { badgeCount, itemsLabel } from "../cart-count";

type CartButtonProps = Omit<ButtonProps, "children" | "size" | "variant"> & {
  /** Items in the cart (sum of quantities); no badge when 0 or unknown. */
  count?: number;
  /** Raised after each add to replay the badge's bump; 0 or unset: none. */
  bump?: number;
};

export function CartButton({
  count,
  bump = 0,
  className,
  ...props
}: CartButtonProps) {
  const showCount = count !== undefined && count > 0;

  return (
    <Button
      variant="ghost"
      size="icon"
      className={cn("relative", className)}
      {...props}
    >
      <ShoppingBag aria-hidden />
      {/* The whole name in one string: separate hidden spans run together
          ("Cart120 items") when a screen reader joins them. */}
      <span className="sr-only">
        {showCount ? `Cart, ${itemsLabel(count)}` : "Cart"}
      </span>
      {showCount && (
        <Badge
          key={bump}
          variant="brand"
          // The capped number is for eyes; the name above has the exact count.
          aria-hidden
          data-bump={bump > 0 || undefined}
          // Over the bag's top-right corner, inside the 44px target.
          className={cn(
            "absolute top-0.5 right-0.5 min-w-5 justify-center px-1",
            bump > 0 && "animate-bump",
          )}
        >
          {badgeCount(count)}
        </Badge>
      )}
    </Button>
  );
}
