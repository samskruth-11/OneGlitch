import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Badge } from "./badge";

describe("Badge", () => {
  it("shows its text in a plain, non-interactive element", () => {
    render(<Badge>New</Badge>);
    const badge = screen.getByText("New");
    expect(badge.tagName).toBe("SPAN");
    expect(badge).toHaveAttribute("data-slot", "badge");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("can carry hidden words that give a bare number its meaning", () => {
    render(
      <Badge variant="brand">
        3 <span className="sr-only">items in cart</span>
      </Badge>,
    );
    const badge = screen
      .getByText("items in cart")
      .closest("[data-slot=badge]");
    // What a screen reader announces: the number and the hidden words.
    expect(badge).toHaveTextContent("3 items in cart");
  });

  it("lets the caller's classes win over its own", () => {
    render(<Badge className="px-3">Veg</Badge>);
    const badge = screen.getByText("Veg");
    expect(badge).toHaveClass("px-3");
    expect(badge).not.toHaveClass("px-2.5");
  });
});
