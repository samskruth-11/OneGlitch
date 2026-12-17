import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { THEME_STORAGE_KEY, ThemeProvider } from "./theme-provider";
import { ThemeMenu } from "./theme-menu";

// The menu's keyboard and focus behaviour is tested in its stories (a real
// browser). This test covers the connection: a pick reaches next-themes.
// jsdom lacks two browser APIs used here: matchMedia (next-themes reads the
// system setting) and ResizeObserver (Radix measures the menu's trigger).
function stubBrowserApis() {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
}

const html = document.documentElement;

describe("ThemeMenu", () => {
  beforeEach(() => {
    localStorage.clear();
    html.removeAttribute("data-theme");
    stubBrowserApis();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ticks the stored choice and applies a new one", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    render(
      <ThemeProvider>
        <ThemeMenu />
      </ThemeProvider>,
    );

    fireEvent.keyDown(screen.getByRole("button", { name: "Theme" }), {
      key: "Enter",
    });
    expect(
      await screen.findByRole("menuitemradio", { name: "Light" }),
    ).toHaveAttribute("aria-checked", "true");

    fireEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));

    expect(html).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });
});
