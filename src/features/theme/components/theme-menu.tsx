"use client";

// ThemeMenu: the theme switch for tight spaces (the storefront header, where
// a 360px phone has no room for ThemeToggle's three segments). An icon
// button opens a menu with the same three choices, as radio items.
//
// The icon shows the theme on screen now (sun or moon), drawn by CSS from
// `data-theme` on <html>, so it's right on the first paint, before React
// knows the stored choice. The tick in the menu waits for hydration, like
// ThemeToggle's selection (use-hydrated.ts).
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useHydrated } from "@/lib/use-hydrated";
import {
  isThemeChoice,
  THEME_CHOICES,
  type ThemeChoice,
} from "../theme-choices";

type ThemeMenuViewProps = {
  /** The selected choice; leave it out before hydration (nothing ticked). */
  value?: ThemeChoice;
  onChange: (value: ThemeChoice) => void;
  /** Open from the start (stories, so axe checks the open menu). */
  defaultOpen?: boolean;
};

/** Props only, no theme logic: stories render it in each state. */
export function ThemeMenuView({
  value,
  onChange,
  defaultOpen,
}: ThemeMenuViewProps) {
  return (
    <DropdownMenu defaultOpen={defaultOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Theme">
          <Sun aria-hidden className="dark:hidden" />
          <Moon aria-hidden className="hidden dark:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          // "" ticks nothing: Radix needs a string, and none of ours is empty.
          value={value ?? ""}
          onValueChange={(next) => {
            if (isThemeChoice(next)) onChange(next);
          }}
        >
          {THEME_CHOICES.map((choice) => (
            <DropdownMenuRadioItem key={choice.value} value={choice.value}>
              {choice.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The theme menu, connected to ThemeProvider. Use this one in the app. */
export function ThemeMenu() {
  const { theme, setTheme } = useTheme();
  const hydrated = useHydrated();

  return (
    <ThemeMenuView
      value={hydrated && isThemeChoice(theme) ? theme : undefined}
      onChange={setTheme}
    />
  );
}
