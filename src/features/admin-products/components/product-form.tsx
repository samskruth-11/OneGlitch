"use client";

// ProductForm: add or edit one product (name, price, category, in stock,
// link name, photo). Like CheckoutForm and SignInForm it only collects and
// checks the fields; saving is the caller's (`onSubmit`): the page passes a
// server action, stories and tests a fake.
//
// How a save runs, in order:
//   1. React Hook Form checks the fields with productSchema, the schema the
//      server action uses. A bad field shows its message, the first one gets
//      focus, nothing is sent.
//   2. onSubmit gets the values **as typed** (getValues(), price as text):
//      the server parses them with the same schema, so it works out the
//      paise itself. The button says "Saving…"; a second press is ignored.
//   3. Success ({ ok: true }): the caller navigates to the product list,
//      and the button stays busy until the list replaces this page, so it
//      can't be pressed again. A refusal comes back as an outcome: field messages go
//      under their fields (first one focused), anything else shows above the
//      buttons as an alert, and the owner's typing is kept.
// While the photo uploads, Save waits (PhotoField reports busy), so a
// product can't be saved pointing at a photo that isn't there yet.
//
// New products get a link name made from the name as it's typed, until the
// owner edits the link name themselves. An existing product's link name
// never changes by itself: old links would break.
import { useId, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useController, useForm, useWatch } from "react-hook-form";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { productPath } from "@/features/catalog/paths";
import { slugify } from "@/features/catalog/slug";
import type { PreparedPhoto } from "../product-photo";
import {
  type ProductField,
  type ProductInput,
  productSchema,
} from "../product-schema";
import type { SaveProductOutcome } from "../save-product";
import type { UploadResult } from "../upload-photo";
import { PhotoField, type PhotoFieldProps } from "./photo-field";
import { ProductFormActions } from "./product-form-actions";

export type CategoryOption = { id: string; name: string };

/** The "No category" choice's value in the Select (category ids are UUIDs). */
const NO_CATEGORY = "none";

type ProductFormProps = {
  mode: "create" | "edit";
  shopSlug: string;
  categories: CategoryOption[];
  defaultValues: ProductInput;
  /** The URL of the product's current photo, if it has one. */
  photoSrc: string | null;
  onSubmit: (values: ProductInput) => Promise<SaveProductOutcome | void>;
  uploadPhoto: (path: string, photo: PreparedPhoto) => Promise<UploadResult>;
  /** The photo's check and redraw; the browser's canvas unless given. */
  preparePhoto?: PhotoFieldProps["prepare"];
  /** Where Cancel goes: the product list. */
  backHref: string;
};

const FIELDS: readonly ProductField[] = [
  "name",
  "price",
  "categoryId",
  "inStock",
  "slug",
  "imagePath",
];

export function ProductForm({
  mode,
  shopSlug,
  categories,
  defaultValues,
  photoSrc,
  onSubmit,
  uploadPhoto,
  preparePhoto,
  backHref,
}: ProductFormProps) {
  const t = useTranslations("AdminProducts.form");
  // Each form's fields get ids of their own. Next.js keeps the page you
  // leave in the document, hidden, so the edit form and the add form can
  // both be there; with fixed ids ("product-name") every label pointed at
  // the first form's fields.
  const formId = useId();
  const [message, setMessage] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Once true, the name stops filling in the link name.
  const [slugEdited, setSlugEdited] = useState(mode === "edit");
  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm({ resolver: zodResolver(productSchema), defaultValues });
  // useWatch, not watch(): a subscription the React Compiler can work with.
  const slug = useWatch({ control, name: "slug" });
  // Select is controlled (Radix), so the category goes through a controller,
  // not register(). Its ref lets a refused category take focus.
  // Destructured: the React Compiler's lint reads `field.ref` as a ref read
  // during render; a ref passed straight on as a prop is fine.
  const {
    field: {
      ref: categoryRef,
      value: categoryId,
      onChange: setCategoryId,
      onBlur: onCategoryBlur,
    },
  } = useController({ control, name: "categoryId" });
  const saving = isSubmitting || leaving;

  const submit = handleSubmit(async () => {
    setMessage(null);
    const outcome = await onSubmit(getValues());
    if (outcome?.ok) setLeaving(true);
    if (!outcome || outcome.ok) return;
    if (outcome.reason !== "invalid") {
      setMessage(t(`outcome.${outcome.reason}`));
      return;
    }
    const wrong = FIELDS.filter((field) => outcome.fieldErrors[field]);
    wrong.forEach((field, index) =>
      setError(
        field,
        { type: "server", message: outcome.fieldErrors[field] },
        { shouldFocus: index === 0 },
      ),
    );
  });

  const link = productPath(shopSlug, slug.trim() || "…");

  return (
    <form
      noValidate
      className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto]"
      onSubmit={(event) => {
        if (saving || photoBusy) event.preventDefault();
        else void submit(event);
      }}
    >
      <div className="flex flex-col gap-5">
        <Field
          id={`${formId}-name`}
          label={t("nameLabel")}
          error={errors.name?.message}
        >
          <Input
            autoComplete="off"
            {...register("name", {
              onChange: (event) => {
                if (slugEdited) return;
                setValue("slug", slugify(event.target.value), {
                  shouldValidate: isSubmitted,
                });
              },
            })}
          />
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field
            id={`${formId}-price`}
            label={t("priceLabel")}
            hint={t("priceHint")}
            error={errors.price?.message}
          >
            <Input
              inputMode="decimal"
              autoComplete="off"
              {...register("price")}
            />
          </Field>
          <Field
            id={`${formId}-category`}
            label={t("categoryLabel")}
            hint={t("categoryHint")}
            error={errors.categoryId?.message}
          >
            <Select
              ref={categoryRef}
              onBlur={onCategoryBlur}
              // The form keeps "" for no category; Select can't use "".
              value={categoryId || NO_CATEGORY}
              onValueChange={(value) =>
                setCategoryId(value === NO_CATEGORY ? "" : value)
              }
              options={[
                { value: NO_CATEGORY, label: t("noCategory") },
                ...categories.map((c) => ({ value: c.id, label: c.name })),
              ]}
            />
          </Field>
        </div>
        <Checkbox
          id={`${formId}-in-stock`}
          label={t("inStockLabel")}
          hint={t("inStockHint")}
          {...register("inStock")}
        />
        <Field
          id={`${formId}-slug`}
          label={t("slugLabel")}
          hint={t(mode === "edit" ? "slugHintEdit" : "slugHint", {
            path: link,
          })}
          error={errors.slug?.message}
        >
          <Input
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            {...register("slug", {
              onChange: () => setSlugEdited(true),
            })}
          />
        </Field>
      </div>

      <div className="lg:row-span-2 lg:w-72">
        <PhotoField
          shopSlug={shopSlug}
          initialSrc={photoSrc}
          upload={uploadPhoto}
          prepare={preparePhoto}
          onBusyChange={setPhotoBusy}
          error={errors.imagePath?.message}
          onChange={(path) =>
            setValue("imagePath", path, {
              shouldDirty: true,
              shouldValidate: isSubmitted,
            })
          }
        />
      </div>

      {/* Under the fields in the first column; on a laptop the photo
          column spans both rows beside it, on a phone it comes before. */}
      <ProductFormActions
        mode={mode}
        message={message}
        saving={saving}
        waiting={photoBusy}
        backHref={backHref}
        className="lg:col-start-1"
      />
    </form>
  );
}
