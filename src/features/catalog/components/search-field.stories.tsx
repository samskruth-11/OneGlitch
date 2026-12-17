import { useState } from "react";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { SearchField } from "./search-field";

const meta = preview.meta({
  title: "Catalog/SearchField",
  component: SearchField,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    id: "story-search",
    label: "Search this shop",
    clearLabel: "Clear search",
    value: "",
    onValueChange: () => {},
  },
  // The field is controlled: the story keeps the text, as ShopSearch does.
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className="w-full max-w-md">
        <SearchField {...args} value={value} onValueChange={setValue} />
      </div>
    );
  },
});

/** 48px high; typing shows the clear button, which empties the field and keeps focus. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const field = canvas.getByRole("searchbox", { name: "Search this shop" });
    await expect(field.getBoundingClientRect().height).toBe(48);
    await expect(canvas.queryByRole("button", { name: "Clear search" })).toBe(
      null,
    );
    await userEvent.type(field, "pav");
    await userEvent.click(canvas.getByRole("button", { name: "Clear search" }));
    await expect(field).toHaveValue("");
    await expect(field).toHaveFocus();
  },
});

/** With text in it. */
export const Filled = meta.story({ args: { value: "ladi pav" } });

/** At phone width it fills the row. */
export const Phone = meta.story({
  args: { value: "plum cake" },
  decorators: [(Story) => <div className="w-80">{Story()}</div>],
});
