// /admin/<shop>/products/<id>: edit one product (Step 33).
// Like the add page, plus the product itself: read through the session
// client for this shop only, so another shop's id, a made-up id or a
// malformed one is a 404, the same as a shop the user doesn't run.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { adminProductsPath } from "@/features/admin/admin-path";
import { AdminBackLink } from "@/features/admin/components/admin-back-link";
import { requireShopMember } from "@/features/admin/server/admin-session";
import { formValuesFor } from "@/features/admin-products/admin-product";
import { ProductEditor } from "@/features/admin-products/components/product-editor";
import { ProductFormSkeleton } from "@/features/admin-products/components/product-skeletons";
import {
  getShopCategories,
  getShopProduct,
} from "@/features/admin-products/server/admin-products";
import { localize } from "@/features/catalog/catalogue";
import { productImageUrl } from "@/features/catalog/product-image";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/admin/[shop]/products/[product]">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminProducts");
  return { title: t("editTitle") };
}

export default function EditProductPage({ params }: Props) {
  const t = useTranslations("AdminProducts");
  return (
    <Suspense fallback={<ProductFormSkeleton label={t("loadingForm")} />}>
      <EditProduct params={params} title={t("editTitle")} back={t("title")} />
    </Suspense>
  );
}

async function EditProduct({
  params,
  title,
  back,
}: Pick<Props, "params"> & { title: string; back: string }) {
  const { shop: slug, product: productId } = await params;
  const shop = await requireShopMember(slug);
  const [product, categories, locale, messages] = await Promise.all([
    getShopProduct(shop.id, productId),
    getShopCategories(shop.id),
    getLocale(),
    getMessages(),
  ]);
  if (!product) notFound();

  return (
    <>
      <AdminBackLink href={adminProductsPath(shop.slug)}>{back}</AdminBackLink>
      <h1 className="mt-2 font-display text-display-md">{title}</h1>
      <p className="text-base text-muted-foreground">
        {localize(product.name, locale)} · {shop.name}
      </p>
      <div className="mt-6">
        <NextIntlClientProvider
          messages={{ AdminProducts: messages.AdminProducts }}
        >
          <ProductEditor
            shopSlug={shop.slug}
            productId={product.id}
            categories={categories.map((c) => ({
              id: c.id,
              name: localize(c.name, locale),
            }))}
            defaultValues={formValuesFor(product)}
            photoSrc={productImageUrl(
              publicEnv.NEXT_PUBLIC_SUPABASE_URL,
              product.imagePath,
            )}
            backHref={adminProductsPath(shop.slug)}
          />
        </NextIntlClientProvider>
      </div>
    </>
  );
}
