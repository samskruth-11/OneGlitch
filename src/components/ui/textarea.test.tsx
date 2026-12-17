import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Label } from "./label";
import { Textarea } from "./textarea";

function AddressField(props: { invalid?: boolean; disabled?: boolean }) {
  return (
    <form aria-label="Delivery">
      <Label htmlFor="address">Delivery address</Label>
      <Textarea
        id="address"
        name="address"
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.invalid ? "address-error" : undefined}
        disabled={props.disabled}
      />
      {props.invalid && (
        <p id="address-error">Add the house, street and area.</p>
      )}
    </form>
  );
}

describe("Textarea", () => {
  it("is a multi-line text box named by its label", () => {
    render(<AddressField />);
    const field = screen.getByRole("textbox", { name: "Delivery address" });
    expect(field.tagName).toBe("TEXTAREA");
  });

  it("keeps line breaks and sends them with the form", () => {
    render(<AddressField />);
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "12, 2nd Cross\nVidyanagar" },
    });
    const form = screen.getByRole<HTMLFormElement>("form", {
      name: "Delivery",
    });
    expect(new FormData(form).get("address")).toBe("12, 2nd Cross\nVidyanagar");
  });

  it("announces an invalid field and its message", () => {
    render(<AddressField invalid />);
    const field = screen.getByRole("textbox");
    expect(field).toBeInvalid();
    expect(field).toHaveAccessibleDescription(
      "Add the house, street and area.",
    );
  });

  it("can be disabled", () => {
    render(<AddressField disabled />);
    expect(screen.getByRole("textbox")).toBeDisabled();
  });

  it("lets the caller's classes win over its own", () => {
    render(<Textarea aria-label="Note" className="min-h-16 px-3" />);
    const field = screen.getByLabelText("Note");
    expect(field).toHaveClass("min-h-16", "px-3");
    expect(field).not.toHaveClass("min-h-28", "px-4");
  });
});
