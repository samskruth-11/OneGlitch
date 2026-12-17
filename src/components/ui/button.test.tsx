import type { FormEvent } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Button } from "./button";

describe("Button", () => {
  it("is a button that doesn't submit forms unless asked to", () => {
    render(<Button>Add to cart</Button>);
    const button = screen.getByRole("button", { name: "Add to cart" });
    expect(button).toHaveAttribute("type", "button");
  });

  it("submits its form when it is a submit button", () => {
    const onSubmit = vi.fn((event: FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button type="submit">Place order</Button>
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Place order" }));
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("runs onClick when clicked, but not when disabled", () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Add</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onClick).toHaveBeenCalledOnce();

    rerender(
      <Button onClick={onClick} disabled>
        Add
      </Button>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("renders its child instead of a button with asChild", () => {
    render(
      <Button asChild variant="outline">
        <a href="#cart">View cart</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "View cart" });
    expect(link).toHaveAttribute("href", "#cart");
    expect(link).toHaveAttribute("data-slot", "button");
    expect(link).not.toHaveAttribute("type");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("lets the caller's classes win over its own", () => {
    render(<Button className="w-full px-8">Checkout</Button>);
    const button = screen.getByRole("button", { name: "Checkout" });
    expect(button).toHaveClass("w-full", "px-8");
    expect(button).not.toHaveClass("px-5");
  });
});
