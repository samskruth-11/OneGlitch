// Field: one form field's frame (label, optional hint, the control, and an
// error message), with the accessibility links made for you, so no form
// has to remember them:
//
//   <Field id="phone" label="Mobile number" hint="The shop calls this number."
//     error={errors.phone?.message}>
//     <Input type="tel" autoComplete="tel" {...register("phone")} />
//   </Field>
//
// What it wires, through Radix Slot (the same merge as Button's asChild):
// - the control gets `id`, so the <Label htmlFor> names it;
// - `aria-describedby` points at the error, then the hint, so a screen
//   reader reads "Enter a 10-digit mobile number. The shop calls…";
// - `aria-invalid` while there's an error (the control's red border follows
//   that attribute).
// Order on screen: label, hint (read before typing, and not hidden by a
// phone's keyboard), control, error right under it.
// Don't set `id` or `aria-describedby` on the child: its own values would
// replace these.
import type { ReactNode } from "react";
import { Slot } from "radix-ui";
import { cn } from "@/lib/cn";
import { Label } from "./label";

type FieldProps = {
  /** The control's id; the hint and error ids are made from it. */
  id: string;
  label: ReactNode;
  /** A short instruction or example, shown under the label. */
  hint?: ReactNode;
  /** The current error message; none means the field is valid. */
  error?: string;
  /** One control: Input, Textarea or Select. */
  children: ReactNode;
  className?: string;
};

export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: FieldProps) {
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy =
    [error && errorId, hint && hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div data-slot="field" className={cn("flex flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <Slot.Root
        id={id}
        aria-describedby={describedBy}
        aria-invalid={error ? true : undefined}
      >
        {children}
      </Slot.Root>
      {error && (
        <p id={errorId} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
