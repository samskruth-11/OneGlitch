import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Skeleton } from "./skeleton";

describe("Skeleton", () => {
  it("is hidden from screen readers; the container announces loading", () => {
    render(
      <div role="status" aria-busy="true">
        <span className="sr-only">Loading products</span>
        <Skeleton className="h-4 w-32" />
      </div>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading products");
    const skeleton = screen
      .getByRole("status")
      .querySelector("[data-slot=skeleton]");
    expect(skeleton).toHaveAttribute("aria-hidden", "true");
  });

  it("takes its size from the caller, and the caller's corners win", () => {
    render(
      <Skeleton data-testid="photo" className="aspect-square rounded-lg" />,
    );
    const skeleton = screen.getByTestId("photo");
    expect(skeleton).toHaveClass("aspect-square", "rounded-lg");
    expect(skeleton).not.toHaveClass("rounded-md");
  });
});
