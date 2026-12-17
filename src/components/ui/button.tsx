// Button: the one button style for the whole app, in shadcn/ui's structure
// (DESIGN-SYSTEM.md "Components"), restyled to our tokens.
//
// - Variants live in `buttonVariants` (cva), so a style is chosen by name,
//   never by `if` statements in the component. Links that should look like
//   buttons can use `buttonVariants()` or `asChild`.
// - `asChild` renders the child element instead of a <button>, with the
//   button's classes and props merged onto it (Radix Slot):
//     <Button asChild><a href="/cart">View cart</a></Button>
// - Every size gives at least a 44px target: a comfortable thumb target on a
//   phone. `icon-sm` draws a 36px circle (for buttons over a photo, where a
//   44px one covers too much of it) and keeps the 44px target with an
//   invisible ::after ring 4px wider all round, which takes the taps. `sm`
//   draws a 40px pill (a row of chips) the same way, 2px above and below.
// - The focus ring comes from the base styles (globals.css), the same for
//   every focusable element.
import type { ComponentProps } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import { cn } from "@/lib/cn";

export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap",
    "transition duration-(--duration-fast) ease-standard active:scale-98",
    // Disabled controls are exempt from WCAG contrast, so opacity is fine here.
    "disabled:pointer-events-none disabled:opacity-50",
    // aria-disabled: looks the same but stays focusable (a button that
    // disables itself under the user's finger would drop keyboard focus).
    // The caller ignores presses while it's set.
    "aria-disabled:cursor-not-allowed aria-disabled:opacity-50",
    // Icons get a size unless they set their own (`size-*`).
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  ],
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/70",
        outline:
          "border border-input bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
        ghost:
          "bg-transparent text-foreground hover:bg-accent hover:text-accent-foreground",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        link: "rounded-sm bg-transparent text-foreground underline underline-offset-4 hover:decoration-2",
        // Over a photo (the add button on a product card): a raised surface.
        floating:
          "bg-card text-card-foreground shadow-float hover:bg-secondary hover:text-secondary-foreground",
      },
      size: {
        // 40px drawn, 44px target: the ::after ring reaches 2px above and
        // below (rows of chips, like the shop's categories).
        sm: "relative h-10 px-4 text-base after:absolute after:inset-x-0 after:-inset-y-0.5 after:rounded-full [&_svg:not([class*='size-'])]:size-4.5",
        md: "h-11 px-5 text-base",
        lg: "h-12 px-6 text-md",
        icon: "size-11",
        "icon-sm":
          "relative size-9 after:absolute after:-inset-1 after:rounded-full [&_svg:not([class*='size-'])]:size-4.5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  },
);

export type ButtonProps = ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  };

export function Button({
  className,
  variant,
  size,
  asChild = false,
  type,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      // A <button> inside a form submits it unless told otherwise. Most of
      // ours aren't submit buttons, so "button" is the default; a submit
      // button says type="submit". A child element (asChild) keeps its own.
      type={asChild ? type : (type ?? "button")}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
