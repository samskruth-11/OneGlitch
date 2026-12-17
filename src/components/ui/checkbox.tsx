// Checkbox: the browser's own checkbox with its label and an optional hint.
//
//   <Checkbox id="in-stock" label="In stock" hint="Untick when it's sold out."
//     {...register("inStock")} />
//
// - Native: works before JavaScript loads, inside plain
//   GET forms, with the keyboard (Space) and screen readers, at no cost.
//   `accent-primary` colours it with our brand token; the browser picks a
//   tick colour that contrasts with it.
// - The box sits inside its <label>, so the whole row (at least 44px high)
//   toggles it: a 20px box alone is too small a target for a thumb.
// - The hint is outside the label (the name stays short) and is linked
//   with aria-describedby, so a screen reader reads it after the name.
// - Every other prop (name, value, checked, onChange, ref from React Hook
//   Form's register) goes to the <input>.
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Label } from "./label";

type CheckboxProps = Omit<ComponentProps<"input">, "type" | "id"> & {
  /** The input's id; the hint's id is made from it. */
  id: string;
  label: ReactNode;
  /** A short explanation, shown under the label. */
  hint?: ReactNode;
};

export function Checkbox({
  id,
  label,
  hint,
  className,
  ...props
}: CheckboxProps) {
  const hintId = `${id}-hint`;
  return (
    <div data-slot="checkbox" className={cn("flex flex-col", className)}>
      <Label
        htmlFor={id}
        className="min-h-11 cursor-pointer gap-3 has-disabled:cursor-not-allowed has-disabled:opacity-50"
      >
        <input
          id={id}
          type="checkbox"
          aria-describedby={hint ? hintId : undefined}
          className="size-5 shrink-0 cursor-[inherit] accent-primary"
          {...props}
        />
        {label}
      </Label>
      {hint && (
        // pl-8: the box (20px) and the gap (12px), so the hint lines up
        // with the label's text.
        <p id={hintId} className="-mt-2 pl-8 text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}
