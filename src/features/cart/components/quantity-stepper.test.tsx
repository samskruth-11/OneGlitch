import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QuantityStepper } from "./quantity-stepper";

function renderStepper(value: number, max?: number) {
  const onChange = vi.fn();
  render(
    <QuantityStepper
      value={value}
      max={max}
      itemName="Ladi pav"
      onChange={onChange}
    />,
  );
  return onChange;
}

describe("QuantityStepper", () => {
  it("is a labelled group that shows the quantity", () => {
    renderStepper(2);
    const group = screen.getByRole("group", { name: "Quantity of Ladi pav" });
    expect(group).toHaveTextContent("2");
  });

  it("asks for one more or one fewer", () => {
    const onChange = renderStepper(2);
    fireEvent.click(screen.getByRole("button", { name: "One more Ladi pav" }));
    expect(onChange).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "One fewer Ladi pav" }));
    expect(onChange).toHaveBeenLastCalledWith(1);
  });

  it("offers to remove the item at 1", () => {
    const onChange = renderStepper(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Ladi pav" }));
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it("stays focusable but does nothing at the limit", () => {
    const onChange = renderStepper(5, 5);
    const more = screen.getByRole("button", { name: "One more Ladi pav" });
    expect(more).toHaveAttribute("aria-disabled", "true");
    expect(more).toBeEnabled();
    fireEvent.click(more);
    expect(onChange).not.toHaveBeenCalled();
  });
});
