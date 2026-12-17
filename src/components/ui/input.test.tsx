import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Input } from "./input";
import { Label } from "./label";

function Field(props: { invalid?: boolean; disabled?: boolean }) {
  return (
    <>
      <Label htmlFor="phone">Phone</Label>
      <Input
        id="phone"
        type="tel"
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.invalid ? "phone-error" : undefined}
        disabled={props.disabled}
      />
      {props.invalid && <p id="phone-error">Enter a 10-digit number</p>}
    </>
  );
}

describe("Input and Label", () => {
  it("are linked: the field is found by its label's text", () => {
    render(<Field />);
    expect(screen.getByLabelText("Phone")).toHaveAttribute("type", "tel");
  });

  it("passes typing through to onChange", () => {
    const onChange = vi.fn();
    render(<Input aria-label="Name" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Asha" },
    });
    expect(onChange).toHaveBeenCalledOnce();
    expect(screen.getByLabelText("Name")).toHaveValue("Asha");
  });

  it("announces an invalid field and its message", () => {
    render(<Field invalid />);
    const input = screen.getByLabelText("Phone");
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription("Enter a 10-digit number");
  });

  it("can be disabled", () => {
    render(<Field disabled />);
    expect(screen.getByLabelText("Phone")).toBeDisabled();
  });

  it("lets the caller's classes win over its own", () => {
    render(<Input aria-label="Pincode" className="w-32 px-3" />);
    const input = screen.getByLabelText("Pincode");
    expect(input).toHaveClass("w-32", "px-3");
    expect(input).not.toHaveClass("w-full", "px-4");
  });
});
