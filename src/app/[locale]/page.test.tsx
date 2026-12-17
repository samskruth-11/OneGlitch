import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
// Imported through the `@/` alias on purpose: proves tests resolve it too.
import Home from "@/app/[locale]/page";
import { renderWithIntl } from "@/features/i18n/test-utils";

// ShopShowcase is an async Server Component, which Vitest can't render yet
// (DECISIONS: async Server Components are covered end to end); here it's a
// stand-in, and ShopRows has its own test and story.
vi.mock("@/features/catalog/components/shop-showcase", () => ({
  ShopShowcase: () => <p>Shop rows</p>,
}));

// The page builds a photo URL from the public Supabase address; unit tests
// run without environment values (vitest.unit.config.mts), so they get a
// stand-in address.
vi.mock("@/lib/env/public", () => ({
  publicEnv: { NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co" },
}));

// Finds elements the way a user (or a screen reader) would, by role and
// name, not by CSS class.
describe("Home page", () => {
  it("says what the app is in its one main heading", () => {
    renderWithIntl(<Home />);

    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "The shop down your road, now open online.",
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("has its sections in order, each named by its heading", () => {
    renderWithIntl(<Home />);

    const names = screen
      .getAllByRole("region")
      .map((region) => region.getAttribute("aria-labelledby"));
    expect(names).toEqual([
      "shops-title",
      "how-it-works-title",
      "owners-title",
      "closing-title",
    ]);
    expect(
      screen.getByRole("region", { name: "Shops open now" }),
    ).toHaveTextContent("Shop rows");
  });

  it("has a skip link to the main content, and the site's footer", () => {
    renderWithIntl(<Home />);

    expect(
      screen.getByRole("link", { name: "Skip to content" }),
    ).toHaveAttribute("href", "#main");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
  });
});
