"use client";

import { useId } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/cn";
import { useHydrated } from "@/lib/use-hydrated";
import {
  isThemeChoice,
  THEME_CHOICES,
  type ThemeChoice,
} from "../theme-choices";

export type { ThemeChoice };

/** "labels": the words on each segment; "icons": a sun, moon and screen. */
export type ThemeToggleVariant = "labels" | "icons";

const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

type ThemeToggleViewProps = {
  /** The selected choice. Leave it out when it isn't known yet (before hydration). */
  value?: ThemeChoice;
  /** Called with the choice the visitor picks. */
  onChange: (value: ThemeChoice) => void;
  variant?: ThemeToggleVariant;
};

/**
 * Three-way theme switch: Light, Dark or System (follow the device).
 * Props only, no theme logic: `ThemeToggle` connects it to the app's theme,
 * and stories render it directly in each state. For tight spaces (the
 * storefront header) use `ThemeMenu`, which offers the same choices.
 *
 * Native radio buttons, so arrow keys, focus and screen-reader announcements
 * work without extra code; the inputs are visually hidden and their labels
 * are styled as segments. The `icons` variant (the site footer) shows a
 * sun, moon and screen: the word stays in the label for screen readers
 * (`sr-only`) and as the hover tooltip (`title`), since an icon alone can
 * be unclear. Every segment is at least 44px, like every target here.
 */
export function ThemeToggleView({
  value,
  onChange,
  variant = "labels",
}: ThemeToggleViewProps) {
  // A unique group name, so two switches on one page don't share a selection.
  const name = useId();
  const icons = variant === "icons";

  return (
    // w-fit: keeps its own width even inside a flex column, which would
    // otherwise stretch it to full width.
    <fieldset className="inline-flex w-fit gap-1 rounded-full border bg-card p-1">
      <legend className="sr-only">Theme</legend>
      {THEME_CHOICES.map((choice) => {
        const Icon = ICONS[choice.value];
        return (
          <label
            key={choice.value}
            title={icons ? choice.label : undefined}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center rounded-full text-sm font-medium text-muted-foreground transition-colors duration-(--duration-fast) ease-standard hover:text-foreground has-checked:bg-primary has-checked:text-primary-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring",
              icons ? "min-w-11" : "px-4",
            )}
          >
            <input
              type="radio"
              name={name}
              value={choice.value}
              checked={value === choice.value}
              onChange={() => onChange(choice.value)}
              className="sr-only"
            />
            {icons && <Icon aria-hidden className="size-4.5" />}
            <span className={icons ? "sr-only" : undefined}>
              {choice.label}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** The theme switch, connected to ThemeProvider. Use this one in the app. */
export function ThemeToggle({ variant }: { variant?: ThemeToggleVariant }) {
  const { theme, setTheme } = useTheme();
  // The stored choice is known only in the browser (see use-hydrated.ts).
  // The page colours are already right before this: the provider's inline
  // script set them before the first paint.
  const hydrated = useHydrated();

  return (
    <ThemeToggleView
      value={hydrated && isThemeChoice(theme) ? theme : undefined}
      onChange={setTheme}
      variant={variant}
    />
  );
}
