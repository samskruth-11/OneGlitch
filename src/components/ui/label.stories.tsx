import preview from "../../../.storybook/preview";
import { Input } from "./input";
import { Label } from "./label";

const meta = preview.meta({
  title: "UI/Label",
  component: Label,
  tags: ["autodocs"],
  args: { htmlFor: "pincode", children: "Pincode" },
});

/** Clicking the label focuses its field. */
export const WithInput = meta.story({
  render: (args) => (
    <div className="flex w-48 flex-col gap-2">
      <Label {...args} />
      <Input id="pincode" inputMode="numeric" autoComplete="postal-code" />
    </div>
  ),
});
