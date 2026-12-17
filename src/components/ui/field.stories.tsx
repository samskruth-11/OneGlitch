import preview from "../../../.storybook/preview";
import { Field } from "./field";
import { Input } from "./input";
import { Textarea } from "./textarea";

const meta = preview.meta({
  title: "UI/Field",
  component: Field,
  tags: ["autodocs"],
  args: {
    id: "name",
    label: "Your name",
    children: <Input autoComplete="name" />,
  },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
});

export const Default = meta.story({});

/** The hint sits under the label, so a phone's keyboard can't cover it. */
export const WithHint = meta.story({
  args: {
    id: "phone",
    label: "Mobile number",
    hint: "The shop calls this number about your order.",
    children: <Input type="tel" autoComplete="tel" />,
  },
});

/** The error goes right under the control and is read before the hint. */
export const WithError = meta.story({
  args: {
    id: "phone",
    label: "Mobile number",
    hint: "The shop calls this number about your order.",
    error: "Enter a 10-digit Indian mobile number.",
    children: <Input type="tel" autoComplete="tel" defaultValue="98765" />,
  },
});

export const WithTextarea = meta.story({
  args: {
    id: "address",
    label: "Delivery address",
    hint: "House or flat, street, area and a landmark.",
    children: <Textarea autoComplete="street-address" />,
  },
});
