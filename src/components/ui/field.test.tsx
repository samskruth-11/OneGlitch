import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field } from "./field";
import { Input } from "./input";
import { Textarea } from "./textarea";

describe("Field", () => {
  it("names its control with the label", () => {
    render(
      <Field id="name" label="Your name">
        <Input autoComplete="name" />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Your name" });
    expect(input).toHaveAttribute("id", "name");
    expect(input).toHaveAttribute("autocomplete", "name");
  });

  it("describes the control with its hint", () => {
    render(
      <Field
        id="phone"
        label="Mobile number"
        hint="The shop calls this number."
      >
        <Input type="tel" />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Mobile number" });
    expect(input).toHaveAccessibleDescription("The shop calls this number.");
    expect(input).not.toBeInvalid();
  });

  it("marks an error invalid and reads it before the hint", () => {
    render(
      <Field
        id="phone"
        label="Mobile number"
        hint="The shop calls this number."
        error="Enter a 10-digit Indian mobile number."
      >
        <Input type="tel" />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Mobile number" });
    expect(input).toBeInvalid();
    expect(input).toHaveAccessibleDescription(
      "Enter a 10-digit Indian mobile number. The shop calls this number.",
    );
  });

  it("drops the links when there's nothing to describe", () => {
    render(
      <Field id="name" label="Your name">
        <Input />
      </Field>,
    );
    const input = screen.getByRole("textbox", { name: "Your name" });
    expect(input).not.toHaveAttribute("aria-describedby");
    expect(input).not.toHaveAttribute("aria-invalid");
  });

  it("wraps a Textarea the same way", () => {
    render(
      <Field id="address" label="Delivery address" error="Add the area.">
        <Textarea />
      </Field>,
    );
    const field = screen.getByRole("textbox", { name: "Delivery address" });
    expect(field.tagName).toBe("TEXTAREA");
    expect(field).toHaveAccessibleDescription("Add the area.");
  });
});
