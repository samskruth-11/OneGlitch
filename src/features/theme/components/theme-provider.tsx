"use client";

// Light and dark themes, from the visitor's choice or their system setting.
//
// How the theme reaches the page, in order:
// 1. Server: the HTML has no `data-theme`, so the light tokens in `:root` apply.
// 2. Browser, while it parses the start of <body>: next-themes' inline
//    script reads the stored choice (localStorage, THEME_STORAGE_KEY;
//    "system" when nothing is stored), turns "system" into light or dark
//    with matchMedia("(prefers-color-scheme: dark)"), and sets `data-theme`
//    and `color-scheme` on <html>. This happens before the first paint, so
//    a dark-mode visitor never sees a flash of the light page.
// 3. React hydrates. <html> carries `suppressHydrationWarning` (layout.tsx)
//    because the script changed its attributes after the server rendered it.
// 4. Choosing a theme (ThemeToggle) stores it and updates the attribute.
//    A change to the system setting, or a choice made in another tab, is
//    followed live.
//
// What can go wrong: with localStorage blocked (some private modes) the
// choice isn't remembered and each visit follows the system setting; with
// JavaScript off the page stays light.
import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ReactNode } from "react";

/** localStorage key for the visitor's choice: "light", "dark" or "system". */
// Prefixed so another app on the same origin (localhost:3000) can't clash.
export const THEME_STORAGE_KEY = "thela-theme";

export function ThemeProvider({ children }: { children: ReactNode }) {
  return (
    <NextThemesProvider
      // tokens.css switches the semantic colours on <html data-theme="dark">.
      attribute="data-theme"
      defaultTheme="system"
      enableSystem
      storageKey={THEME_STORAGE_KEY}
      // Without this, every element's colour transition would run at once
      // when the theme changes, which looks like a slow, uneven fade.
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  );
}
