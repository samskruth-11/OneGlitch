import { expect, userEvent } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Checkbox } from "./checkbox";

const meta = preview.meta({
  title: "UI/Checkbox",
  component: Checkbox,
  tags: ["autodocs"],
  args: { id: "in-stock", label: "In stock" },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
});

/** Keyboard: Tab focuses the box (ring), Space ticks it; a tap on the label too. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const box = canvas.getByRole("checkbox", { name: "In stock" });
    await userEvent.click(canvas.getByText("In stock"));
    await expect(box).toBeChecked();
    await userEvent.keyboard(" ");
    await expect(box).not.toBeChecked();
  },
});

export const Checked = meta.story({ args: { defaultChecked: true } });

/** The hint is read after the name ("In stock, Shoppers can add it…"). */
export const WithHint = meta.story({
  args: {
    defaultChecked: true,
    hint: "Shoppers can add it to their cart. Untick it when it's sold out.",
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("checkbox")).toHaveAccessibleDescription(
      "Shoppers can add it to their cart. Untick it when it's sold out.",
    );
  },
});

export const Disabled = meta.story({ args: { disabled: true } });
