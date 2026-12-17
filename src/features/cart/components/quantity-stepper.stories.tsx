import { useState } from "react";
import { expect, userEvent } from "storybook/test";
import preview from "../../../../.storybook/preview";
import { QuantityStepper } from "./quantity-stepper";

function Controlled({ start, max }: { start: number; max?: number }) {
  const [value, setValue] = useState(start);
  return (
    <QuantityStepper
      value={value}
      max={max}
      itemName="Ladi pav"
      onChange={setValue}
    />
  );
}

const meta = preview.meta({
  title: "Cart/QuantityStepper",
  component: QuantityStepper,
  tags: ["autodocs"],
});

/** Keyboard: Tab to +, press Enter twice; the number follows. */
export const Default = meta.story({
  render: () => <Controlled start={2} />,
  play: async ({ canvas }) => {
    const more = canvas.getByRole("button", { name: "One more Ladi pav" });
    more.focus();
    await userEvent.keyboard("{Enter}{Enter}");
    await expect(canvas.getByRole("group")).toHaveTextContent("4");
    await expect(more).toHaveFocus();
  },
});

/** At 1, − becomes a bin: pressing it removes the line. */
export const AtOne = meta.story({ render: () => <Controlled start={1} /> });

/** At the maximum, + is dimmed but keeps focus. */
export const AtMaximum = meta.story({
  render: () => <Controlled start={20} />,
});
