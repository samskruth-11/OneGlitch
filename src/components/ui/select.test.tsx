import { createRef } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field } from "./field";
import { Select } from "./select";

const OPTIONS = [
  { value: "breads", label: "Breads" },
  { value: "cakes", label: "Cakes" },
];

describe("Select", () => {
  it("takes Field's id, description and error onto its trigger", () => {
    render(
      <Field
        id="category"
        label="Category"
        hint="Where it shows"
        error="Pick one"
      >
        <Select options={OPTIONS} placeholder="Choose" />
      </Field>,
    );
    const trigger = screen.getByRole("combobox", { name: "Category" });
    expect(trigger).toHaveAttribute("id", "category");
    expect(trigger).toHaveAttribute("aria-invalid", "true");
    expect(trigger).toHaveAccessibleDescription("Pick one Where it shows");
    expect(trigger).toHaveTextContent("Choose");
  });

  it("shows the chosen option's label and gives its ref to the trigger", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<Select options={OPTIONS} value="cakes" ref={ref} />);
    expect(screen.getByRole("combobox")).toHaveTextContent("Cakes");
    expect(ref.current).toBe(screen.getByRole("combobox"));
  });

  it("sends its value with a plain form when named", () => {
    const { container } = render(
      <form>
        <Select options={OPTIONS} name="category" defaultValue="breads" />
      </form>,
    );
    const form = container.querySelector("form")!;
    expect(new FormData(form).get("category")).toBe("breads");
  });
});
