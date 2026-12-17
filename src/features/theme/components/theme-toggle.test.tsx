import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { THEME_STORAGE_KEY, ThemeProvider } from "./theme-provider";
import { ThemeToggle } from "./theme-toggle";

// jsdom has no matchMedia, which next-themes uses to read the system
// setting. This fake answers "prefers dark?" with the given value.
// next-themes listens with the older addListener API, so both are stubbed.
function mockSystemPrefersDark(dark: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: dark && query === "(prefers-color-scheme: dark)",
    media: query,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

function renderToggle(variant?: "labels" | "icons") {
  render(
    <ThemeProvider>
      <ThemeToggle variant={variant} />
    </ThemeProvider>,
  );
}

const html = document.documentElement;

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    html.removeAttribute("data-theme");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("offers light, dark and system as one labelled group", () => {
    mockSystemPrefersDark(false);
    renderToggle();

    const group = screen.getByRole("group", { name: "Theme" });
    expect(group).toBeInTheDocument();
    expect(
      screen.getAllByRole("radio").map((r) => r.getAttribute("value")),
    ).toEqual(["light", "dark", "system"]);
  });

  it("follows the system setting when nothing is stored", async () => {
    mockSystemPrefersDark(true);
    renderToggle();

    expect(
      await screen.findByRole("radio", { name: "System", checked: true }),
    ).toBeInTheDocument();
    expect(html).toHaveAttribute("data-theme", "dark");
  });

  it("applies and remembers the theme the visitor picks", () => {
    mockSystemPrefersDark(false);
    renderToggle();

    fireEvent.click(screen.getByRole("radio", { name: "Dark" }));

    expect(screen.getByRole("radio", { name: "Dark" })).toBeChecked();
    expect(html).toHaveAttribute("data-theme", "dark");
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("shows icons when asked, and keeps each choice's name for screen readers", () => {
    mockSystemPrefersDark(false);
    renderToggle("icons");

    const dark = screen.getByRole("radio", { name: "Dark" });
    // The word is there for a screen reader, not on screen; the icon shows.
    expect(screen.getByText("Dark")).toHaveClass("sr-only");
    expect(dark.closest("label")).toHaveAttribute("title", "Dark");

    fireEvent.click(dark);
    expect(dark).toBeChecked();
    expect(html).toHaveAttribute("data-theme", "dark");
  });

  it("restores a stored choice over the system setting", async () => {
    localStorage.setItem(THEME_STORAGE_KEY, "light");
    mockSystemPrefersDark(true);
    renderToggle();

    expect(
      await screen.findByRole("radio", { name: "Light", checked: true }),
    ).toBeInTheDocument();
    expect(html).toHaveAttribute("data-theme", "light");
  });
});
