import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "./empty-state";

describe("EmptyState", () => {
  it("says what's empty as a heading, with the way forward", () => {
    render(
      <EmptyState
        icon={<svg data-testid="icon" />}
        title="No products match these filters"
        description="Try fewer filters, or clear them to see everything."
        action={<button type="button">Clear filters</button>}
      />,
    );
    expect(
      screen.getByRole("heading", {
        level: 2,
        name: "No products match these filters",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Try fewer filters, or clear them to see everything."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Clear filters" }),
    ).toBeInTheDocument();
  });

  it("hides the decorative icon from screen readers", () => {
    render(<EmptyState icon={<svg data-testid="icon" />} title="No orders" />);
    expect(screen.getByTestId("icon").parentElement).toHaveAttribute(
      "aria-hidden",
      "true",
    );
  });

  it.each([1, 3] as const)(
    "takes the heading level the page needs (h%i)",
    (level) => {
      render(<EmptyState title="No orders yet" titleAs={`h${level}`} />);
      expect(
        screen.getByRole("heading", { level, name: "No orders yet" }),
      ).toBeInTheDocument();
    },
  );
});
