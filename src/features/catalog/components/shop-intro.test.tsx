import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "@/features/i18n/messages/en.json";
import { ShopBreadcrumb } from "./shop-breadcrumb";
import { ShopIntro } from "./shop-intro";

const shop = { slug: "kesari-oven", name: "Kesari Oven" };

// Only the words these components read, as their story gives them.
function withWords(ui: ReactNode) {
  return render(
    <NextIntlClientProvider locale="en" messages={{ Shop: messages.Shop }}>
      {ui}
    </NextIntlClientProvider>,
  );
}

describe("ShopIntro", () => {
  it("ends the trail at the shop and names the page after it", () => {
    withWords(<ShopIntro shop={shop} />);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(
      within(nav).getByRole("link", { name: "All shops" }),
    ).toHaveAttribute("href", "/#shops");
    expect(within(nav).queryByRole("link", { name: "Kesari Oven" })).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Kesari Oven" }),
    ).toBeInTheDocument();
  });
});

describe("ShopBreadcrumb", () => {
  it("links back to the shop from a page under it", () => {
    withWords(
      <ShopBreadcrumb
        shop={shop}
        between={[{ label: "Breads", href: "/store/kesari-oven/c/breads" }]}
        page="Ladi pav (6 pcs)"
      />,
    );
    const names = screen
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(names).toEqual([
      ["All shops", "/#shops"],
      ["Kesari Oven", "/store/kesari-oven"],
      ["Breads", "/store/kesari-oven/c/breads"],
    ]);
    expect(screen.getAllByRole("listitem").at(-1)).toHaveTextContent(
      "Ladi pav (6 pcs)",
    );
  });
});
