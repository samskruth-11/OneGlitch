import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Checkbox } from "./checkbox";

describe("Checkbox", () => {
  it("is a checkbox named by its label, with the hint as its description", () => {
    render(
      <Checkbox
        id="in-stock"
        label="In stock"
        hint="Untick when it's sold out."
      />,
    );
    const box = screen.getByRole("checkbox", { name: "In stock" });
    expect(box).toHaveAccessibleDescription("Untick when it's sold out.");
  });

  it("has no description without a hint", () => {
    render(<Checkbox id="in-stock" label="In stock" />);
    expect(screen.getByRole("checkbox")).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("toggles when its label is clicked, not only the box", () => {
    render(<Checkbox id="in-stock" label="In stock" />);
    fireEvent.click(screen.getByText("In stock"));
    expect(screen.getByRole("checkbox")).toBeChecked();
  });

  it("sends its value with the form under its name when ticked", () => {
    render(
      <form aria-label="Filters">
        <Checkbox
          id="available"
          name="available"
          value="1"
          label="In stock only"
          defaultChecked
        />
      </form>,
    );
    const form = screen.getByRole<HTMLFormElement>("form", { name: "Filters" });
    expect(new FormData(form).get("available")).toBe("1");
  });

  it("can be disabled", () => {
    render(<Checkbox id="in-stock" label="In stock" disabled />);
    expect(screen.getByRole("checkbox")).toBeDisabled();
  });
});
