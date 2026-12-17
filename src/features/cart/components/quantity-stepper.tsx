// QuantityStepper: − 2 + for a cart line. Controlled: the parent (the cart,
// Step 25) owns the number and gets the next one through onChange. It's only
// used inside Client Components, since onChange can't come from the server,
// so it needs no "use client" of its own.
//
// Accessibility:
// - A labelled group ("Quantity of Ladi pav") with buttons that say what
//   they do ("One more Ladi pav"); at 1, − becomes "Remove Ladi pav" with a
//   bin icon, because pressing it takes the line out of the cart.
// - The number is an <output> with aria-live, so a screen reader hears the
//   new quantity after each press.
// - At a limit the button is aria-disabled, not disabled: a disabled button
//   loses keyboard focus, and the user would be thrown back to the page.
import { Minus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_QUANTITY, stepQuantity } from "../quantity";

type QuantityStepperProps = {
  value: number;
  onChange: (next: number) => void;
  /** The product's name, used in the buttons' labels. */
  itemName: string;
  min?: number;
  max?: number;
  /** `sm` on a product card's photo: 36px buttons, each still a 44px target. */
  size?: "md" | "sm";
  className?: string;
};

const stepButton =
  "rounded-full aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export function QuantityStepper({
  value,
  onChange,
  itemName,
  min = 0,
  max = MAX_QUANTITY,
  size = "md",
  className,
}: QuantityStepperProps) {
  const buttonSize = size === "sm" ? "icon-sm" : "icon";
  const atMin = value <= min;
  const atMax = value >= max;
  const removes = min === 0 && value === 1;
  const step = (delta: -1 | 1) => {
    if ((delta < 0 && atMin) || (delta > 0 && atMax)) return;
    onChange(stepQuantity(value, delta, { min, max }));
  };

  return (
    <div
      role="group"
      aria-label={`Quantity of ${itemName}`}
      data-slot="quantity-stepper"
      className={cn(
        "inline-flex items-center rounded-full border border-input bg-card",
        className,
      )}
    >
      <Button
        variant="ghost"
        size={buttonSize}
        className={stepButton}
        aria-label={removes ? `Remove ${itemName}` : `One fewer ${itemName}`}
        data-step="fewer"
        aria-disabled={atMin || undefined}
        onClick={() => step(-1)}
      >
        {removes ? <Trash2 aria-hidden /> : <Minus aria-hidden />}
      </Button>
      <output
        aria-live="polite"
        className={cn(
          "text-center font-medium tabular-nums",
          size === "sm" ? "min-w-6 text-sm" : "min-w-8 text-base",
        )}
      >
        {value}
      </output>
      <Button
        variant="ghost"
        size={buttonSize}
        className={stepButton}
        aria-label={`One more ${itemName}`}
        data-step="more"
        aria-disabled={atMax || undefined}
        onClick={() => step(1)}
      >
        <Plus aria-hidden />
      </Button>
    </div>
  );
}
