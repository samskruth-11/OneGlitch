"use client";

// Select: our own dropdown for choosing one value from a list, in place of
// the browser's native one (14 Dec 2026).
// Built on Radix Select (in the `radix-ui` package we already use); this
// file styles it to our tokens and gives it one simple shape:
//
//   <Field id="sort" label="Sort">
//     <Select options={[{ value: "shelf", label: "Shop order" }, …]}
//       value={sort} onValueChange={setSort} />
//   </Field>
//
// What Radix handles:
//   1. The trigger is a button with role "combobox"; Enter, Space or the
//      arrow keys open the list with the chosen option highlighted.
//   2. Arrow keys move, Home/End jump, typing letters jumps to an option,
//      Enter or Space chooses, Escape closes. Focus returns to the trigger.
//   3. The list opens under the trigger at its width, flips above when
//      there's no room, and scrolls when it's long.
//   4. With a `name` it also renders a hidden native <select>, so the value
//      is sent with a plain form, like any field.
//
// Field passes `id`, `aria-describedby` and `aria-invalid` to Select (Slot);
// they go on the trigger, so the label names it and errors are read with it.
// `ref` and `onBlur` go there too, so React Hook Form's Controller can focus
// the field on an error.
//
// Radix reserves the empty string (it clears the value), so an option can't
// have value "". A "none" choice needs a value of its own (product-form.tsx).
import type { ComponentProps, Ref } from "react";
import { Check, ChevronDown } from "lucide-react";
import { Select as SelectPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";

export type SelectOption = { value: string; label: string };

type SelectProps = Omit<
  ComponentProps<typeof SelectPrimitive.Root>,
  "children" | "dir"
> &
  Pick<
    ComponentProps<"button">,
    "id" | "aria-describedby" | "aria-invalid" | "onBlur" | "className"
  > & {
    options: readonly SelectOption[];
    /** Shown when nothing is chosen yet. */
    placeholder?: string;
    ref?: Ref<HTMLButtonElement>;
  };

export function Select({
  options,
  placeholder,
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  onBlur,
  className,
  ref,
  ...rootProps
}: SelectProps) {
  return (
    <SelectPrimitive.Root {...rootProps}>
      <SelectPrimitive.Trigger
        ref={ref}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid}
        onBlur={onBlur}
        data-slot="select-trigger"
        className={cn(
          // Input's box: 44px, 16px text (no zoom on iPhone), `input` border.
          "flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-card pr-3 pl-4 text-left text-md text-foreground",
          "transition-colors duration-(--duration-fast) ease-standard",
          "data-placeholder:text-muted-foreground",
          "aria-invalid:border-destructive",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
      >
        <span className="truncate">
          <SelectPrimitive.Value placeholder={placeholder} />
        </span>
        <SelectPrimitive.Icon asChild>
          <ChevronDown
            aria-hidden
            className="size-5 shrink-0 text-muted-foreground"
          />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={6}
          data-slot="select-content"
          className={cn(
            "z-50 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-float",
            // Never taller than the room Radix measured on screen.
            "max-h-(--radix-select-content-available-height)",
            "origin-(--radix-select-content-transform-origin)",
            // Opens with pop-in; no exit animation: Radix Select removes
            // the list at once on close (unlike Dialog, it has no Presence).
            "animate-pop-in",
          )}
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value}
                className={cn(
                  "relative flex min-h-11 cursor-default items-center rounded-sm py-2 pr-3 pl-9 text-md select-none",
                  // The keyboard ring stays inside the option (as in DropdownMenu).
                  "focus-visible:-outline-offset-2",
                  "data-highlighted:bg-accent data-highlighted:text-accent-foreground",
                  "data-disabled:pointer-events-none data-disabled:opacity-50",
                )}
              >
                <span className="absolute left-3 flex size-4 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check aria-hidden className="size-4" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>
                  {option.label}
                </SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}
