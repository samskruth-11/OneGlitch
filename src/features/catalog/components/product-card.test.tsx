import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ProductCard, type ProductCardProps } from "./product-card";

const ladiPav: ProductCardProps = {
  name: "Ladi pav",
  detail: "6 pieces",
  pricePaise: 4000,
  href: "/kesari-oven/ladi-pav",
  imageSrc: null,
  inStock: true,
  action: <button type="button">Add Ladi pav to cart</button>,
};

describe("ProductCard", () => {
  it("is one link to the product, named after it", () => {
    render(<ProductCard {...ladiPav} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAccessibleName("Ladi pav");
    expect(links[0]).toHaveAttribute("href", "/kesari-oven/ladi-pav");
  });

  it("shows the name as a heading, the detail and the price", () => {
    render(<ProductCard {...ladiPav} />);
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent(
      "Ladi pav",
    );
    expect(screen.getByText("6 pieces")).toBeInTheDocument();
    expect(screen.getByText("₹40")).toBeInTheDocument();
  });

  it("shows the add button while in stock", () => {
    render(<ProductCard {...ladiPav} />);
    expect(
      screen.getByRole("button", { name: "Add Ladi pav to cart" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Sold out today")).toBeNull();
  });

  it("swaps the add button for a badge when sold out", () => {
    render(<ProductCard {...ladiPav} inStock={false} />);
    expect(screen.getByText("Sold out today")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("link")).toHaveAccessibleName("Ladi pav");
  });

  it("treats the photo as decoration: the name is the text", () => {
    render(<ProductCard {...ladiPav} imageSrc="/photos/ladi-pav.avif" />);
    expect(screen.queryByRole("img")).toBeNull();
  });
});
