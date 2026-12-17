import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import { Field } from "./field";
import { Select } from "./select";

const SORTS = [
  { value: "shelf", label: "Shop order" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
];

const meta = preview.meta({
  title: "UI/Select",
  component: Select,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { options: SORTS, defaultValue: "shelf" },
  render: (args) => (
    <Field id="story-select" label="Sort" className="w-full max-w-sm">
      <Select {...args} />
    </Field>
  ),
});

/**
 * By keyboard: Enter opens the list on the chosen option, arrows move,
 * Enter chooses, focus is back on the trigger.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("combobox", { name: "Sort" });
    await expect(trigger.getBoundingClientRect().height).toBe(44);
    await expect(trigger).toHaveTextContent("Shop order");
    trigger.focus();
    await userEvent.keyboard("{Enter}");
    const list = await screen.findByRole("listbox");
    // It fades in (animate-pop-in): visible once the animation has started.
    await waitFor(() => expect(list).toBeVisible());
    await expect(
      screen.getByRole("option", { name: "Shop order" }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowDown}{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(trigger).toHaveTextContent("Price: low to high");
    await expect(trigger).toHaveFocus();
  },
});

/** Escape closes it without changing the value. */
export const Escape = meta.story({
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("combobox", { name: "Sort" });
    await userEvent.click(trigger);
    await screen.findByRole("listbox");
    await userEvent.keyboard("{ArrowDown}{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(trigger).toHaveTextContent("Shop order");
    await expect(trigger).toHaveFocus();
  },
});

/**
 * Open, for the accessibility check and to compare in both themes.
 *
 * While open, Radix hides the rest of the page from screen readers
 * (`aria-hidden`) and keeps focus in the list, so the trigger under it
 * can't be reached; axe still counts it as "focusable inside aria-hidden".
 * Unlike DropdownMenu, Radix Select has no non-modal mode to avoid that, so
 * this one rule is off for this story only; every other rule runs.
 */
export const Open = meta.story({
  args: { defaultOpen: true },
  parameters: {
    a11y: {
      config: { rules: [{ id: "aria-hidden-focus", enabled: false }] },
    },
  },
});

/** Nothing chosen yet: the placeholder, in `muted-foreground`. */
export const Placeholder = meta.story({
  args: { defaultValue: undefined, placeholder: "Choose a category" },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox")).toHaveTextContent(
      "Choose a category",
    );
  },
});

/** Inside Field with an error: red border, the message read with it. */
export const Invalid = meta.story({
  render: (args) => (
    <Field
      id="story-select"
      label="Category"
      error="Choose a category"
      className="w-full max-w-sm"
    >
      <Select {...args} defaultValue={undefined} placeholder="Choose one" />
    </Field>
  ),
  play: async ({ canvas }) => {
    const trigger = canvas.getByRole("combobox", { name: "Category" });
    await expect(trigger).toHaveAttribute("aria-invalid", "true");
    await expect(trigger).toHaveAccessibleDescription("Choose a category");
  },
});

export const Disabled = meta.story({ args: { disabled: true } });

/** In a plain form: with a `name`, the value is sent like a native field's. */
export const InAPlainForm = meta.story({
  args: { name: "sort", onValueChange: fn() },
  render: function Render(args) {
    const [sent, setSent] = useState("");
    return (
      <form
        className="flex max-w-sm flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSent(String(new FormData(event.currentTarget).get("sort")));
        }}
      >
        <Field id="story-select" label="Sort">
          <Select {...args} />
        </Field>
        <Button type="submit">Send</Button>
        <output>{sent}</output>
      </form>
    );
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "Sort" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Price: high to low" }),
    );
    await expect(args.onValueChange).toHaveBeenCalledWith("price-desc");
    // The page is hidden from screen readers until the list has closed.
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await userEvent.click(canvas.getByRole("button", { name: "Send" }));
    await expect(canvas.getByRole("status")).toHaveTextContent("price-desc");
  },
});
