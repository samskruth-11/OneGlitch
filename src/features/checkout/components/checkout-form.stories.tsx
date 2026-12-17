import { NextIntlClientProvider } from "next-intl";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { CheckoutForm } from "./checkout-form";

const filled = {
  name: "Asha Rao",
  phone: "98765 43210",
  email: "asha@example.com",
  house: "12, Sai Residency",
  street: "2nd Cross, Vidyanagar",
  landmark: "Near the bus stop",
  pinCode: "580021",
};

const meta = preview.meta({
  title: "Checkout/CheckoutForm",
  component: CheckoutForm,
  tags: ["autodocs"],
  args: { onSubmit: fn(async () => undefined) },
  decorators: [
    // The form reads its words with useTranslations, as on the page. The
    // widths are the form's on the checkout page: a phone's (320px), and
    // from `sm` about what the card gives it (576px), so the landmark and
    // PIN code sit side by side as they do there.
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="w-80 sm:w-xl">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

export const Empty = meta.story({});

/**
 * The address is four fields in a "Delivery address" group: flat/house,
 * street and area, an optional landmark, and the PIN code. No city or
 * state: the shop delivers locally.
 */
export const Filled = meta.story({
  args: { defaultValues: filled },
  play: async ({ canvas }) => {
    const address = canvas.getByRole("group", { name: "Delivery address" });
    await expect(within(address).getAllByRole("textbox")).toHaveLength(4);
  },
});

/** On a phone the landmark and the PIN code each take a row of their own. */
export const FilledPhone = meta.story({
  args: { defaultValues: filled },
  globals: { viewport: { value: "mobile2" } },
});

/** Place order with nothing filled in: every field says what it needs. */
export const Invalid = meta.story({
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Place order" }));
    const name = canvas.getByRole("textbox", { name: "Your name" });
    await expect(name).toHaveFocus();
    await expect(name).toHaveAccessibleDescription("Enter your name.");
    await expect(
      canvas.getByRole("textbox", { name: "PIN code" }),
    ).toHaveAccessibleDescription("Enter your PIN code.");
    // The landmark is the one field that may stay empty.
    await expect(
      canvas.getByRole("textbox", { name: "Landmark (optional)" }),
    ).not.toBeInvalid();
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
});

/** A PIN code with a digit missing: the message shows what one looks like. */
export const PinCodeInvalid = meta.story({
  args: { defaultValues: { ...filled, pinCode: "58002" } },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Place order" }));
    const pinCode = canvas.getByRole("textbox", { name: "PIN code" });
    await waitFor(() => expect(pinCode).toHaveFocus());
    await expect(pinCode).toHaveAccessibleDescription(
      "Enter a 6-digit PIN code, like 580021.",
    );
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
});

/**
 * The server checks the same rules again. If it refuses address fields,
 * each message goes under its own field and the first one gets focus.
 */
export const AddressRefusedByServer = meta.story({
  args: {
    defaultValues: filled,
    onSubmit: fn(async () => ({
      fieldErrors: {
        street: "Enter your street and area.",
        pinCode: "Enter a 6-digit PIN code, like 580021.",
      },
    })),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Place order" }));
    const street = canvas.getByRole("textbox", { name: "Street and area" });
    await waitFor(() => expect(street).toHaveFocus());
    await expect(street).toHaveAccessibleDescription(
      "Enter your street and area.",
    );
    await expect(
      canvas.getByRole("textbox", { name: "PIN code" }),
    ).toBeInvalid();
  },
});

/** The server said no to the order as a whole (here: something sold out). */
export const OrderMessage = meta.story({
  args: {
    defaultValues: filled,
    onSubmit: fn(async () => ({
      message:
        "Plum cake, 500 g sold out a moment ago. It’s been left out: check the total and place the order again.",
    })),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Place order" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "sold out a moment ago",
    );
  },
});

/** While the order is being sent: one press, one order. */
export const Placing = meta.story({
  args: {
    defaultValues: filled,
    onSubmit: fn(() => new Promise<void>(() => {})),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Place order" }));
    const busy = await canvas.findByRole("button", {
      name: "Placing your order…",
    });
    await userEvent.click(busy);
    await expect(args.onSubmit).toHaveBeenCalledOnce();
  },
});
