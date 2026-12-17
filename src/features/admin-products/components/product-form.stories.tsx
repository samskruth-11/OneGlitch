import { NextIntlClientProvider } from "next-intl";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { formValuesFor } from "../admin-product";
import { ProductForm } from "./product-form";
import {
  CAKES,
  STAND_IN_PHOTO,
  categoryOptions,
  ladiPavValues,
} from "./product-fixtures";

const meta = preview.meta({
  title: "Admin/ProductForm",
  component: ProductForm,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    mode: "create",
    shopSlug: "kesari-oven",
    categories: categoryOptions,
    defaultValues: formValuesFor(null),
    photoSrc: null,
    onSubmit: fn(async () => undefined),
    uploadPhoto: fn(async () => ({ ok: true as const })),
    backHref: "/admin/kesari-oven/products",
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="max-w-4xl">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

/**
 * A new product: in stock, the link name follows the name, a category is
 * chosen from our Select, and the values are sent as typed.
 */
export const Create = meta.story({
  play: async ({ canvas, args }) => {
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Name" }),
      "Benne biscuit, 200 g",
    );
    await expect(
      canvas.getByRole("textbox", { name: "Link name" }),
    ).toHaveValue("benne-biscuit-200-g");
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Price (₹)" }),
      "60",
    );

    const category = canvas.getByRole("combobox", { name: "Category" });
    await expect(category).toHaveTextContent("No category");
    await userEvent.click(category);
    await userEvent.click(await screen.findByRole("option", { name: "Cakes" }));
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await expect(category).toHaveTextContent("Cakes");

    await userEvent.click(canvas.getByRole("button", { name: "Add product" }));
    await waitFor(() =>
      expect(args.onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: CAKES }),
      ),
    );
  },
});

/**
 * Save and Cancel end the form column, right-aligned, Save right-most
 * (14 Dec 2026). From 640px they sit in one row.
 */
export const Edit = meta.story({
  args: {
    mode: "edit",
    defaultValues: ladiPavValues,
    photoSrc: STAND_IN_PHOTO,
  },
  play: async ({ canvas }) => {
    const save = canvas.getByRole("button", { name: "Save changes" });
    const cancel = canvas.getByRole("link", { name: "Cancel" });
    const name = canvas.getByRole("textbox", { name: "Name" });
    const s = save.getBoundingClientRect();
    const c = cancel.getBoundingClientRect();
    const field = name.getBoundingClientRect();
    await expect(c.right).toBeLessThan(s.left);
    await expect(s.top).toBe(c.top);
    // Right edges line up with the fields above (within a pixel).
    await expect(Math.abs(s.right - field.right)).toBeLessThan(1);
  },
});

/** At phone width: stacked, full width, Save on top. */
export const EditPhone = meta.story({
  args: {
    mode: "edit",
    defaultValues: ladiPavValues,
    photoSrc: STAND_IN_PHOTO,
  },
  globals: { viewport: { value: "mobile1" } },
  decorators: [(Story) => <div className="w-[358px]">{Story()}</div>],
  play: async ({ canvas }) => {
    const save = canvas.getByRole("button", { name: "Save changes" });
    const cancel = canvas.getByRole("link", { name: "Cancel" });
    await expect(save.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      cancel.getBoundingClientRect().top,
    );
    await expect(save.getBoundingClientRect().width).toBe(
      cancel.getBoundingClientRect().width,
    );
  },
});

/** Add product with nothing filled in: each field says what it needs. */
export const Invalid = meta.story({
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add product" }));
    const name = canvas.getByRole("textbox", { name: "Name" });
    await expect(name).toHaveFocus();
    await expect(name).toHaveAccessibleDescription("Enter the product's name.");
    await expect(args.onSubmit).not.toHaveBeenCalled();
  },
});

/** The database says the link name is taken: shown under it. */
export const SlugTaken = meta.story({
  args: {
    mode: "edit",
    defaultValues: ladiPavValues,
    onSubmit: fn(async () => ({
      ok: false as const,
      reason: "invalid" as const,
      fieldErrors: {
        slug: "Another product in your shop already uses this link name.",
      },
    })),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(
      canvas.getByRole("textbox", { name: "Link name" }),
    ).toHaveAccessibleDescription(/already uses this link name/);
  },
});

/** While the server saves: one press, one request. */
export const Saving = meta.story({
  args: {
    mode: "edit",
    defaultValues: ladiPavValues,
    onSubmit: fn(() => new Promise<never>(() => {})),
  },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await userEvent.click(
      await canvas.findByRole("button", { name: "Saving…" }),
    );
    await expect(args.onSubmit).toHaveBeenCalledOnce();
  },
});

/** The save didn't go through: said above the buttons, typing kept. */
export const Unavailable = meta.story({
  args: {
    mode: "edit",
    defaultValues: ladiPavValues,
    onSubmit: fn(async () => ({
      ok: false as const,
      reason: "unavailable" as const,
    })),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save changes" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't save just now.",
    );
  },
});
