// /admin/<shop>/products/new: add a product (Step 33).
// Same steps as the list page: static heading, then (streamed) the member
// check and the shop's categories; the form's words reach the browser in
// their own provider with only the `AdminProducts` group.
import type { Metadata } from "next";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { adminProductsPath } from "@/features/admin/admin-path";
import { AdminBackLink } from "@/features/admin/components/admin-back-link";
import { requireShopMember } from "@/features/admin/server/admin-session";
import { formValuesFor } from "@/features/admin-products/admin-product";
import { ProductEditor } from "@/features/admin-products/components/product-editor";
import { ProductFormSkeleton } from "@/features/admin-products/components/product-skeletons";
import { getShopCategories } from "@/features/admin-products/server/admin-products";
import { localize } from "@/features/catalog/catalogue";

type Props = PageProps<"/[locale]/admin/[shop]/products/new">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminProducts");
  return { title: t("newTitle") };
}

export default function NewProductPage({ params }: Props) {
  const t = useTranslations("AdminProducts");
  return (
    <Suspense fallback={<ProductFormSkeleton label={t("loadingForm")} />}>
      <NewProduct params={params} title={t("newTitle")} back={t("title")} />
    </Suspense>
  );
}

async function NewProduct({
  params,
  title,
  back,
}: Pick<Props, "params"> & { title: string; back: string }) {
  const { shop: slug } = await params;
  const shop = await requireShopMember(slug);
  const [categories, locale, messages] = await Promise.all([
    getShopCategories(shop.id),
    getLocale(),
    getMessages(),
  ]);

  return (
    <>
      <AdminBackLink href={adminProductsPath(shop.slug)}>{back}</AdminBackLink>
      <h1 className="mt-2 font-display text-display-md">{title}</h1>
      <p className="text-base text-muted-foreground">{shop.name}</p>
      <div className="mt-6">
        <NextIntlClientProvider
          messages={{ AdminProducts: messages.AdminProducts }}
        >
          <ProductEditor
            shopSlug={shop.slug}
            productId={null}
            categories={categories.map((c) => ({
              id: c.id,
              name: localize(c.name, locale),
            }))}
            defaultValues={formValuesFor(null)}
            photoSrc={null}
            backHref={adminProductsPath(shop.slug)}
          />
        </NextIntlClientProvider>
      </div>
    </>
  );
}
