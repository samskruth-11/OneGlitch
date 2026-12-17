"use client";

// DropdownMenu: a short list of actions or choices that opens from a button
// (an order's actions on the admin page, sort order, language). Built on
// Radix DropdownMenu; this file only styles it.
//
// What Radix handles:
//   1. Opens on click, Enter, Space or ArrowDown on the trigger; focus moves
//      to the first item (ArrowUp: the last).
//   2. Arrow keys move between items, typing a letter jumps to the item that
//      starts with it, Home/End go to the ends; disabled items are skipped.
//   3. Enter/Space or a click runs the item's `onSelect` and closes the menu;
//      Escape or a click outside closes it. Focus returns to the trigger.
//   4. The menu is placed next to the trigger and flips to stay on screen.
//
// Items are 44px high (touch target), the menu floats (shadow), and the
// keyboard focus ring shows inside the item rather than spilling over its
// neighbours.
import type { ComponentProps } from "react";
import { Check } from "lucide-react";
import { DropdownMenu as MenuPrimitive } from "radix-ui";
import { cn } from "@/lib/cn";

/**
 * Non-modal by default. Radix's modal menu hides the rest of the page from
 * screen readers (aria-hidden) while the trigger stays focusable, which axe
 * reports as `aria-hidden-focus`; it also locks page scroll. A menu is a
 * small, quick choice, not a dialog: Escape, a click outside and choosing an
 * item still close it, and focus still returns to the trigger.
 */
export function DropdownMenu({
  modal = false,
  ...props
}: ComponentProps<typeof MenuPrimitive.Root>) {
  return <MenuPrimitive.Root modal={modal} {...props} />;
}
export const DropdownMenuTrigger = MenuPrimitive.Trigger;
export const DropdownMenuGroup = MenuPrimitive.Group;
export const DropdownMenuRadioGroup = MenuPrimitive.RadioGroup;

export function DropdownMenuContent({
  className,
  sideOffset = 6,
  ...props
}: ComponentProps<typeof MenuPrimitive.Content>) {
  return (
    <MenuPrimitive.Portal>
      <MenuPrimitive.Content
        data-slot="dropdown-menu-content"
        sideOffset={sideOffset}
        className={cn(
          "z-50 min-w-48 overflow-y-auto rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-float",
          // Never taller than the space Radix measured on screen.
          "max-h-(--radix-dropdown-menu-content-available-height)",
          // Grow from the trigger's side.
          "origin-(--radix-dropdown-menu-content-transform-origin)",
          "data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out",
          className,
        )}
        {...props}
      />
    </MenuPrimitive.Portal>
  );
}

const itemClasses = [
  "relative flex min-h-11 cursor-default items-center gap-2 rounded-sm px-3 text-base select-none",
  "focus-visible:-outline-offset-2",
  "data-highlighted:bg-accent data-highlighted:text-accent-foreground",
  "data-disabled:pointer-events-none data-disabled:opacity-50",
  "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
];

type DropdownMenuItemProps = ComponentProps<typeof MenuPrimitive.Item> & {
  /** Red text, for actions that remove something (Cancel order). */
  variant?: "default" | "destructive";
};

export function DropdownMenuItem({
  className,
  variant = "default",
  ...props
}: DropdownMenuItemProps) {
  return (
    <MenuPrimitive.Item
      data-slot="dropdown-menu-item"
      className={cn(
        itemClasses,
        variant === "destructive" &&
          "text-destructive data-highlighted:text-destructive",
        className,
      )}
      {...props}
    />
  );
}

/** One choice in a DropdownMenuRadioGroup; the chosen one shows a tick. */
export function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof MenuPrimitive.RadioItem>) {
  return (
    <MenuPrimitive.RadioItem
      data-slot="dropdown-menu-radio-item"
      className={cn(itemClasses, "pl-9", className)}
      {...props}
    >
      <span className="absolute left-3 flex size-4 items-center justify-center">
        <MenuPrimitive.ItemIndicator>
          <Check aria-hidden />
        </MenuPrimitive.ItemIndicator>
      </span>
      {children}
    </MenuPrimitive.RadioItem>
  );
}

export function DropdownMenuLabel({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Label>) {
  return (
    <MenuPrimitive.Label
      data-slot="dropdown-menu-label"
      className={cn(
        "px-3 py-2 text-xs font-medium text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className,
  ...props
}: ComponentProps<typeof MenuPrimitive.Separator>) {
  return (
    <MenuPrimitive.Separator
      data-slot="dropdown-menu-separator"
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}
