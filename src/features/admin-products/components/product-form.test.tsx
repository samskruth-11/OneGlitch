import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { formValuesFor } from "../admin-product";
import type { ProductInput } from "../product-schema";
import type { SaveProductOutcome } from "../save-product";
import { ProductForm } from "./product-form";

const BREADS = "2b8c6f4e-3d1a-4c5b-9e7f-1a2b3c4d5e6f";
const categories = [
  { id: BREADS, name: "Breads" },
  { id: "9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a", name: "Cakes" },
];
const existing: ProductInput = {
  name: "Ladi pav (6 pcs)",
  price: "40",
  categoryId: BREADS,
  inStock: true,
  slug: "ladi-pav-6",
  imagePath: "kesari-oven/ladi-pav-6.avif",
};

const name = () => screen.getByRole("textbox", { name: "Name" });
const price = () => screen.getByRole("textbox", { name: "Price (₹)" });
const slug = () => screen.getByRole("textbox", { name: "Link name" });
const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });

function setup({
  mode = "create" as "create" | "edit",
  defaultValues = formValuesFor(null),
  onSubmit = vi.fn(async (): Promise<SaveProductOutcome | void> => undefined),
  uploadPhoto = vi.fn(async () => ({ ok: true as const })),
} = {}) {
  const view = renderWithIntl(
    <ProductForm
      mode={mode}
      shopSlug="kesari-oven"
      categories={categories}
      defaultValues={defaultValues}
      photoSrc={null}
      onSubmit={onSubmit}
      uploadPhoto={uploadPhoto}
      preparePhoto={async () => ({
        ok: true,
        photo: {
          blob: new Blob(["x"], { type: "image/webp" }),
          type: "image/webp",
          width: 800,
          height: 600,
        },
      })}
      backHref="/admin/kesari-oven/products"
    />,
  );
  const pickPhoto = () =>
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(["x"], "bun.jpg", { type: "image/jpeg" })] },
    });
  const save = (label = mode === "create" ? "Add product" : "Save changes") =>
    fireEvent.click(screen.getByRole("button", { name: label }));
  return { onSubmit, uploadPhoto, pickPhoto, save };
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

describe("ProductForm", () => {
  // Next.js keeps a page you leave in
  // the document, hidden, so after Edit → Cancel → "Add product" there are
  // two forms. With fixed ids ("product-name") both labels pointed at the
  // first form's field: a screen reader heard "Name Name" there and
  // nothing on the form in front.
  it("names each field once when two forms share the document", () => {
    setup({ mode: "edit", defaultValues: existing });
    setup();

    const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const label of ["Name", "Price (₹)", "Link name"]) {
      expect(screen.getAllByRole("textbox", { name: label })).toHaveLength(2);
    }
    expect(screen.getAllByRole("checkbox", { name: "In stock" })).toHaveLength(
      2,
    );
  });

  it("makes a new product's link name from its name, until the owner edits it", () => {
    setup();
    type(name(), "Ladi pav (6 pcs)");
    expect(slug()).toHaveValue("ladi-pav-6-pcs");
    expect(slug()).toHaveAccessibleDescription(
      "The end of the product's link: /store/kesari-oven/p/ladi-pav-6-pcs",
    );

    type(slug(), "ladi-pav");
    type(name(), "Ladi pav (12 pcs)");
    expect(slug()).toHaveValue("ladi-pav");
  });

  it("never changes an existing product's link name by itself", () => {
    setup({ mode: "edit", defaultValues: existing });
    type(name(), "Soft ladi pav");
    expect(slug()).toHaveValue("ladi-pav-6");
    expect(slug()).toHaveAccessibleDescription(/breaks links shared before/);
  });

  it("checks the fields first: messages, focus on the first, nothing sent", async () => {
    const { onSubmit, save } = setup();
    save();

    await waitFor(() => expect(name()).toHaveFocus());
    expect(name()).toHaveAccessibleDescription("Enter the product's name.");
    expect(price()).toHaveAccessibleDescription(
      "Enter the price. In rupees, like 45 or 45.50.",
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("sends the values as typed, price as text, for the server to parse", async () => {
    // Choosing a category opens Radix's list, which needs a real browser:
    // the "Create" story does that. Here it starts chosen.
    const { onSubmit, save } = setup({
      defaultValues: { ...formValuesFor(null), categoryId: BREADS },
    });
    expect(
      screen.getByRole("combobox", { name: "Category" }),
    ).toHaveTextContent("Breads");
    type(name(), "Benne biscuit");
    type(price(), "₹ 1,200.50");
    fireEvent.click(screen.getByRole("checkbox", { name: "In stock" }));
    save();

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        name: "Benne biscuit",
        price: "₹ 1,200.50",
        categoryId: BREADS,
        inStock: false,
        slug: "benne-biscuit",
        imagePath: null,
      }),
    );
  });

  it("puts the server's field messages under their fields", async () => {
    const { save } = setup({
      mode: "edit",
      defaultValues: existing,
      onSubmit: vi.fn(async () => ({
        ok: false as const,
        reason: "invalid" as const,
        fieldErrors: {
          slug: "Another product in your shop already uses this link name.",
        },
      })),
    });
    save();

    await waitFor(() => expect(slug()).toHaveFocus());
    expect(slug()).toHaveAccessibleDescription(/already uses this link name/);
  });

  it("stays busy after a save, while the caller moves to the list", async () => {
    const { onSubmit, save } = setup({
      mode: "edit",
      defaultValues: existing,
      onSubmit: vi.fn(async () => ({ ok: true as const, slug: "ladi-pav-6" })),
    });
    save();

    const busy = await screen.findByRole("button", { name: "Saving…" });
    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    fireEvent.click(busy);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(busy).toHaveTextContent("Saving…");
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("shows a refusal above the buttons and keeps what was typed", async () => {
    const { save } = setup({
      mode: "edit",
      defaultValues: existing,
      onSubmit: vi.fn(async () => ({
        ok: false as const,
        reason: "unavailable" as const,
      })),
    });
    type(price(), "45");
    save();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Couldn't save just now.",
    );
    expect(price()).toHaveValue("45");
  });

  it("waits to save while the photo uploads, then sends its path", async () => {
    let finish: (result: { ok: true }) => void = () => {};
    const { onSubmit, pickPhoto } = setup({
      mode: "edit",
      defaultValues: { ...existing, imagePath: null },
      uploadPhoto: vi.fn(() => new Promise((resolve) => (finish = resolve))),
    });
    pickPhoto();

    const saveButton = screen.getByRole("button", { name: "Save changes" });
    await waitFor(() => expect(saveButton).toBeDisabled());
    finish({ ok: true });
    await waitFor(() => expect(saveButton).toBeEnabled());

    fireEvent.click(saveButton);
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          imagePath: expect.stringMatching(/^kesari-oven\/.+\.webp$/),
        }),
      ),
    );
  });
});
