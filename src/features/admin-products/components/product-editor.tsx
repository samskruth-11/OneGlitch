"use client";

// The product form wired to the real server actions and the real photo
// upload, for the add and edit pages (like SignInPanel for the sign-in
// form). The shop and the product id ride along to the action, which
// checks both on the server; stories and tests use ProductForm directly.
//
// On success the action answers with the list's address (?saved=<slug>)
// and this component navigates there with next-intl's router, which keeps
// the language; replace(), so Back doesn't return to the form just saved.
// (An action can't redirect with the language itself in Next.js 16:
// BUGS 2026-12-12.)
import { useRouter } from "@/features/i18n/navigation";
import type { ProductInput } from "../product-schema";
import {
  createProductAction,
  updateProductAction,
} from "../server/product-actions";
import { uploadPhoto } from "../upload-photo";
import { type CategoryOption, ProductForm } from "./product-form";

type ProductEditorProps = {
  shopSlug: string;
  /** null for a new product. */
  productId: string | null;
  categories: CategoryOption[];
  defaultValues: ProductInput;
  photoSrc: string | null;
  backHref: string;
};

export function ProductEditor({
  shopSlug,
  productId,
  ...props
}: ProductEditorProps) {
  const router = useRouter();
  return (
    <ProductForm
      {...props}
      mode={productId ? "edit" : "create"}
      shopSlug={shopSlug}
      uploadPhoto={uploadPhoto}
      onSubmit={async (values) => {
        const result = productId
          ? await updateProductAction(shopSlug, productId, values)
          : await createProductAction(shopSlug, values);
        if (result.ok) router.replace(result.redirectTo);
        return result;
      }}
    />
  );
}
