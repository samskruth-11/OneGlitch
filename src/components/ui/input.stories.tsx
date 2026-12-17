import preview from "../../../.storybook/preview";
import { Input } from "./input";
import { Label } from "./label";

// Each story shows the field with its Label, the way it's always used.
const meta = preview.meta({
  title: "UI/Input",
  component: Input,
  tags: ["autodocs"],
  args: { id: "name", placeholder: "Asha Rao" },
  decorators: [
    (Story, { args }) => (
      <div className="flex w-72 flex-col gap-2">
        <Label htmlFor={args.id}>Name</Label>
        <Story />
      </div>
    ),
  ],
});

export const Default = meta.story({});

export const Filled = meta.story({ args: { defaultValue: "Asha Rao" } });

/** Phone keypad on mobile; the browser can offer the saved number. */
export const Phone = meta.story({
  args: {
    id: "phone",
    type: "tel",
    inputMode: "numeric",
    autoComplete: "tel",
    placeholder: "98765 43210",
  },
});

/** The message sits right under the field and is linked to it. */
export const Invalid = meta.story({
  args: {
    defaultValue: "98765",
    "aria-invalid": true,
    "aria-describedby": "name-error",
  },
  decorators: [
    (Story) => (
      <>
        <Story />
        <p id="name-error" className="text-sm text-destructive">
          Enter a 10-digit number
        </p>
      </>
    ),
  ],
});

export const Disabled = meta.story({
  args: { disabled: true, defaultValue: "Asha Rao" },
});
