// cn(): joins class names and settles Tailwind conflicts, so a component's
// default classes can be overridden by the `className` its caller passes.
//
//   cn("px-4 text-sm", isActive && "bg-primary", className)
//
// 1. clsx joins: it skips false, null and undefined, and accepts arrays and
//    `{ "class": condition }` objects.
// 2. tailwind-merge settles conflicts: when two classes set the same CSS
//    property (`px-2` then `px-4`), the later one wins and the earlier one
//    is dropped, so the caller's class beats the component's default.
//
// What can go wrong: tailwind-merge only knows Tailwind's default names. Our
// tokens add names it can't place, and it guesses wrong:
//   text-display-2xl  read as a colour, so cn("text-display-2xl",
//                     "text-foreground") would DROP the size;
//   shadow-float      not seen as a shadow, so "shadow-none" can't remove it;
//   ease-standard     not seen as an easing, so "ease-linear" can't replace it.
// The `theme` below teaches it our names. cn.test.ts checks every type size
// in tokens.css, so a new size that isn't recognised fails the tests.
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      // Interface sizes (xs to xl) are already known; display sizes are ours.
      text: [(value: string) => value.startsWith("display-")],
      shadow: ["float", "overlay"],
      ease: ["standard"],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
