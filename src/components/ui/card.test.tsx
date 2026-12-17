import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

describe("Card", () => {
  it("shows its parts in order, with the title as a heading", () => {
    render(
      <Card>
        <CardHeader>
          <CardTitle>Order summary</CardTitle>
          <CardDescription>3 items</CardDescription>
        </CardHeader>
        <CardContent>Total ₹450.00</CardContent>
        <CardFooter>Delivery tomorrow</CardFooter>
      </Card>,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Order summary" }),
    ).toBeInTheDocument();
    const card = screen.getByText("Total ₹450.00").closest("[data-slot=card]");
    expect(card).toHaveTextContent(
      "Order summary3 itemsTotal ₹450.00Delivery tomorrow",
    );
  });

  it("lets the title take the heading level the page needs", () => {
    render(<CardTitle as="h2">Delivery address</CardTitle>);
    expect(
      screen.getByRole("heading", { level: 2, name: "Delivery address" }),
    ).toBeInTheDocument();
  });

  it("lets the caller's classes win over its own", () => {
    render(<Card className="p-0">Photo</Card>);
    const card = screen.getByText("Photo");
    expect(card).toHaveClass("p-0");
    expect(card).not.toHaveClass("p-5");
  });
});
