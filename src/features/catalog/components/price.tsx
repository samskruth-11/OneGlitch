// Price: an amount of money as the shopper sees it, in the display serif
// (the visual direction sets names and prices in Instrument Serif).
//
// It takes integer paise, never rupees, and formats them with formatPaise
// (src/lib/money.ts), so every price on the site is formatted one way:
// 4000 → "₹40", 4550 → "₹45.50". An invalid amount throws instead of
// showing a wrong price.
//
// The amount is wrapped in <data value="45.50">, so the machine-readable
// number sits beside the text (search engines, tests, browser tools).
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";

const priceVariants = cva("font-display tabular-nums", {
  variants: {
    size: {
      /** Product cards in the grid. */
      sm: "text-display-xs",
      /** The featured product, the cart total. */
      md: "text-display-sm",
      /** The product page. */
      lg: "text-display-lg",
    },
  },
  defaultVariants: { size: "sm" },
});

type PriceProps = Omit<ComponentProps<"data">, "value" | "children"> &
  VariantProps<typeof priceVariants> & {
    /** Whole paise: 4550 is ₹45.50. */
    paise: number;
  };

export function Price({ paise, size, className, ...props }: PriceProps) {
  return (
    <data
      data-slot="price"
      value={(paise / 100).toFixed(2)}
      className={cn(priceVariants({ size }), className)}
      {...props}
    >
      {formatPaise(paise)}
    </data>
  );
}
