import { describe, expect, it } from "vitest";
import {
  type AdminProduct,
  formValuesFor,
  sortByName,
  toAdminProduct,
  toListItems,
} from "./admin-product";
import { productSchema } from "./product-schema";

const row = {
  id: "7c1e2d3f-4a5b-4c6d-8e9f-0a1b2c3d4e5f",
  slug: "ladi-pav-6",
  name: { en: "Ladi pav (6 pcs)" },
  price_paise: 4550,
  in_stock: true,
  image_path: "kesari-oven/ladi-pav-6.avif",
  category_id: "2b8c6f4e-3d1a-4c5b-9e7f-1a2b3c4d5e6f",
};

const product = (en: string): AdminProduct => ({
  ...toAdminProduct(row),
  name: { en },
});

describe("toAdminProduct", () => {
  it("turns a row into the admin's product", () => {
    expect(toAdminProduct(row)).toEqual({
      id: row.id,
      slug: "ladi-pav-6",
      name: { en: "Ladi pav (6 pcs)" },
      pricePaise: 4550,
      inStock: true,
      imagePath: "kesari-oven/ladi-pav-6.avif",
      categoryId: row.category_id,
    });
  });

  it("throws on a row without an English name", () => {
    expect(() => toAdminProduct({ ...row, name: { kn: "ಪಾವ್" } })).toThrow();
  });
});

describe("sortByName", () => {
  it("sorts by English name, ignoring case", () => {
    const sorted = sortByName([
      product("rusk"),
      product("Bun"),
      product("atta"),
    ]);
    expect(sorted.map((p) => p.name.en)).toEqual(["atta", "Bun", "rusk"]);
  });
});

describe("toListItems", () => {
  it("names the category and the photo's URL, in the page's language", () => {
    const items = toListItems(
      [
        { ...toAdminProduct(row), name: { en: "Ladi pav", kn: "ಲಾಡಿ ಪಾವ್" } },
        { ...toAdminProduct(row), id: "b", categoryId: null, imagePath: null },
      ],
      [{ id: row.category_id, name: { en: "Breads", kn: "ಬ್ರೆಡ್" } }],
      "kn",
      (path) => (path ? `https://photos.test/${path}` : null),
    );
    expect(items[0]).toEqual({
      id: row.id,
      slug: "ladi-pav-6",
      name: "ಲಾಡಿ ಪಾವ್",
      categoryName: "ಬ್ರೆಡ್",
      pricePaise: 4550,
      inStock: true,
      imageSrc: "https://photos.test/kesari-oven/ladi-pav-6.avif",
    });
    expect(items[1]).toMatchObject({
      name: "Ladi pav (6 pcs)", // no Kannada name: English
      categoryName: null,
      imageSrc: null,
    });
  });

  it("shows no category for one that isn't in the list", () => {
    const [item] = toListItems([toAdminProduct(row)], [], "en", () => null);
    expect(item?.categoryName).toBeNull();
  });
});

describe("formValuesFor", () => {
  it("fills the form from a product, in a shape the schema accepts", () => {
    const values = formValuesFor(toAdminProduct(row));
    expect(values).toMatchObject({ price: "45.50", slug: "ladi-pav-6" });
    expect(productSchema.parse(values).price).toBe(4550);
  });

  it("starts a new product in stock, with nothing else filled", () => {
    expect(formValuesFor(null)).toEqual({
      name: "",
      price: "",
      categoryId: "",
      inStock: true,
      slug: "",
      imagePath: null,
    });
  });

  it("reads no category as the empty choice", () => {
    const values = formValuesFor({ ...toAdminProduct(row), categoryId: null });
    expect(values.categoryId).toBe("");
  });
});
