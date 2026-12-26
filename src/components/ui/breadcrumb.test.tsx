import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Breadcrumb, BreadcrumbSkeleton } from "./breadcrumb";

const crumbs = [
  { label: "All shops", href: "/#shops" },
  { label: "Kesari Oven", href: "/store/kesari-oven" },
];

function renderTrail() {
  render(<Breadcrumb label="Breadcrumb" crumbs={crumbs} current="Breads" />);
  return screen.getByRole("navigation", { name: "Breadcrumb" });
}

describe("Breadcrumb", () => {
  it("is a named landmark with a link for each page above this one", () => {
    const nav = renderTrail();
    expect(
      within(nav).getByRole("link", { name: "All shops" }),
    ).toHaveAttribute("href", "/#shops");
    expect(
      within(nav).getByRole("link", { name: "Kesari Oven" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
  });

  it("ends in this page as plain text, marked as the current one", () => {
    const nav = renderTrail();
    const items = within(nav).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    const last = items[2]!;
    expect(last).toHaveAttribute("aria-current", "page");
    expect(last).toHaveTextContent("Breads");
    expect(within(last).queryByRole("link")).toBeNull();
    // Only the last one is current.
    expect(items[0]).not.toHaveAttribute("aria-current");
  });

  it("keeps the dividers out of what a screen reader hears", () => {
    const nav = renderTrail();
    const dividers = within(nav).getAllByText("/");
    expect(dividers).toHaveLength(2);
    for (const divider of dividers) {
      expect(divider).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("numbers the items for search engines, in order", () => {
    const nav = renderTrail();
    const positions = Array.from(
      nav.querySelectorAll('meta[itemprop="position"]'),
      (meta) => meta.getAttribute("content"),
    );
    expect(positions).toEqual(["1", "2", "3"]);
    expect(nav.querySelectorAll('[itemprop="name"]')).toHaveLength(3);
  });

  it("works for a page with nothing between it and the top", () => {
    render(
      <Breadcrumb
        label="Breadcrumb"
        crumbs={[crumbs[0]!]}
        current="Kesari Oven"
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("Kesari Oven")).toBeInTheDocument();
  });
});

describe("BreadcrumbSkeleton", () => {
  it("is hidden from screen readers", () => {
    const { container } = render(<BreadcrumbSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });
});
