import preview from "../../../.storybook/preview";
import { Label } from "./label";
import { Textarea } from "./textarea";

// Each story shows the field with its Label, the way it's always used.
const meta = preview.meta({
  title: "UI/Textarea",
  component: Textarea,
  tags: ["autodocs"],
  args: {
    id: "address",
    autoComplete: "street-address",
    placeholder: "House, street, area, landmark",
  },
  decorators: [
    (Story, { args }) => (
      <div className="flex w-80 flex-col gap-2">
        <Label htmlFor={args.id}>Delivery address</Label>
        <Story />
      </div>
    ),
  ],
});

export const Default = meta.story({});

/** It grows with the text (where the browser supports `field-sizing`). */
export const Filled = meta.story({
  args: {
    defaultValue:
      "12, 2nd Cross, Vidyanagar\nNear the Hanuman temple\nHubballi 580031",
  },
});

/** The message sits right under the field and is linked to it. */
export const Invalid = meta.story({
  args: {
    defaultValue: "Vidyanagar",
    "aria-invalid": true,
    "aria-describedby": "address-error",
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <p id="address-error" className="text-sm text-destructive">
          Add the house, street and area.
        </p>
      </>
    ),
  ],
});

export const Disabled = meta.story({
  args: { disabled: true, defaultValue: "12, 2nd Cross, Vidyanagar" },
});
