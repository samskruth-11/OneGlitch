import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CartButton } from "./cart-button";

describe("CartButton", () => {
  it("is named Cart and shows no badge while the count is unknown", () => {
    render(<CartButton />);

    expect(screen.getByRole("button")).toHaveAccessibleName("Cart");
    expect(screen.queryByText(/item/)).toBeNull();
  });

  it("shows no badge for an empty cart", () => {
    render(<CartButton count={0} />);

    expect(screen.getByRole("button")).toHaveAccessibleName("Cart");
  });

  it("says the exact count in words; the badge shows 99+", () => {
    render(<CartButton count={120} />);

    expect(screen.getByRole("button")).toHaveAccessibleName("Cart, 120 items");
    expect(screen.getByText("99+")).toBeInTheDocument();
  });

  it("forwards button props, so a sheet trigger can drive it", () => {
    const onClick = vi.fn();
    render(<CartButton count={2} onClick={onClick} aria-expanded={false} />);

    const button = screen.getByRole("button", { name: "Cart, 2 items" });
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });
});
