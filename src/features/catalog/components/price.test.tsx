import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Price } from "./price";

describe("Price", () => {
  it.each([
    [4000, "₹40", "40.00"],
    [4550, "₹45.50", "45.50"],
    [1, "₹0.01", "0.01"],
    [12345000, "₹1,23,450", "123450.00"],
  ])("shows %i paise as %s, with %s as its value", (paise, text, value) => {
    render(<Price paise={paise} />);
    const price = screen.getByText(text);
    expect(price.tagName).toBe("DATA");
    expect(price).toHaveAttribute("value", value);
  });

  it("refuses an amount that isn't whole paise", () => {
    expect(() => render(<Price paise={45.5} />)).toThrow(RangeError);
  });

  it("picks its size by name, and the caller's classes win", () => {
    render(<Price paise={45000} size="lg" className="text-display-md" />);
    const price = screen.getByText("₹450");
    expect(price).toHaveClass("font-display", "text-display-md");
    expect(price).not.toHaveClass("text-display-lg");
  });
});
