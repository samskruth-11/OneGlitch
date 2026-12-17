// Saving a product from the admin form: the server action's steps as a pure
// function, tested with a fake database (save-product.test.ts).
//
// The steps (saveProduct):
//   1. Check the input with productSchema, the form's own schema: the
//      browser checked it already, but a server action can be called with
//      anything. The price becomes paise here, on the server.
//   2. The photo must be in this shop's folder (the database's policy says
//      the same; checking first gives the owner a field message).
//   3. Write through the store, which is the user's session client: RLS and
//      the column grants decide (migration member_products). The shop comes
//      from the server's membership check, never from the browser.
//   4. Turn the database's answer into an outcome the form can show: a
//      taken slug or a foreign category become field messages; a refusal,
//      a vanished product or an outage become one message for the form.
// Nothing is logged but the database's error code.
import { z } from "zod";
import type { LocalizedText } from "@/features/catalog/catalogue";
import {
  type ProductField,
  type ProductValues,
  productSchema,
} from "./product-schema";

export type FieldErrors = Partial<Record<ProductField, string>>;

export type SaveProductOutcome =
  | { ok: true; slug: string }
  | { ok: false; reason: "invalid"; fieldErrors: FieldErrors }
  | { ok: false; reason: "not-found" | "forbidden" | "unavailable" };

/** The columns the form writes (the member's column grants). */
export type ProductRow = {
  name: LocalizedText;
  price_paise: number;
  category_id: string | null;
  in_stock: boolean;
  slug: string;
  image_path: string | null;
};

type DbError = { code?: string } | null;

/** The two writes saveProduct needs (the session client, or a fake). */
export type ProductStore = {
  insert(row: ProductRow & { shop_id: string }): Promise<{ error: DbError }>;
  /** Updates the shop's product with this id; `updated` = rows changed. */
  update(
    id: string,
    shopId: string,
    row: ProductRow,
  ): Promise<{ error: DbError; updated: number }>;
};

export type SaveTarget =
  | { kind: "create" }
  /** `currentName` keeps the other languages when English changes. */
  | { kind: "update"; id: string; currentName: LocalizedText };

export type SaveContext = {
  shop: { id: string; slug: string };
  target: SaveTarget;
};

// Postgres error codes (SQLSTATE) PostgREST passes through.
const UNIQUE_VIOLATION = "23505";
const FOREIGN_KEY_VIOLATION = "23503";
const INSUFFICIENT_PRIVILEGE = "42501";

export const SLUG_TAKEN =
  "Another product in your shop already uses this link name.";
export const CATEGORY_GONE = "Pick a category from the list.";
export const PHOTO_ELSEWHERE = "Upload the photo again.";

/** The first message for each field, from a failed parse. */
export function firstFieldErrors(error: z.ZodError): FieldErrors {
  const fieldErrors: FieldErrors = {};
  for (const issue of error.issues) {
    const field = issue.path[0] as ProductField;
    if (typeof field === "string" && !fieldErrors[field]) {
      fieldErrors[field] = issue.message;
    }
  }
  return fieldErrors;
}

export async function saveProduct(
  input: unknown,
  { shop, target }: SaveContext,
  store: ProductStore,
): Promise<SaveProductOutcome> {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      reason: "invalid",
      fieldErrors: firstFieldErrors(parsed.error),
    };
  }
  const values = parsed.data;
  if (values.imagePath && !values.imagePath.startsWith(`${shop.slug}/`)) {
    return invalid({ imagePath: PHOTO_ELSEWHERE });
  }

  const row = toRow(values, target);
  let error: DbError;
  if (target.kind === "create") {
    ({ error } = await safely(() =>
      store.insert({ ...row, shop_id: shop.id }),
    ));
  } else {
    const result = await safely(() => store.update(target.id, shop.id, row));
    error = result.error;
    if (!error && result.updated === 0)
      return { ok: false, reason: "not-found" };
  }
  if (!error) return { ok: true, slug: values.slug };

  if (error.code === UNIQUE_VIOLATION) return invalid({ slug: SLUG_TAKEN });
  if (error.code === FOREIGN_KEY_VIOLATION)
    return invalid({ categoryId: CATEGORY_GONE });
  if (error.code === INSUFFICIENT_PRIVILEGE)
    return { ok: false, reason: "forbidden" };
  console.error(`save-product: failed (${error.code ?? "unknown"})`);
  return { ok: false, reason: "unavailable" };
}

function toRow(values: ProductValues, target: SaveTarget): ProductRow {
  const currentName = target.kind === "update" ? target.currentName : {};
  return {
    name: { ...currentName, en: values.name },
    price_paise: values.price,
    category_id: values.categoryId,
    in_stock: values.inStock,
    slug: values.slug,
    image_path: values.imagePath,
  };
}

function invalid(fieldErrors: FieldErrors): SaveProductOutcome {
  return { ok: false, reason: "invalid", fieldErrors };
}

/** A store call that throws (network down) reads as an unknown error. */
async function safely<T extends { error: DbError }>(
  call: () => Promise<T>,
): Promise<T | { error: { code: "unreachable" }; updated: 0 }> {
  try {
    return await call();
  } catch {
    return { error: { code: "unreachable" }, updated: 0 };
  }
}
