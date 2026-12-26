// The checkout page (/store/kesari-oven/checkout): the order summary and
// the delivery form, then the order is placed (payment: Step 28).
//
// Rendering, in order:
//   1. Build: prerendered for each shop the layout lists (the shop and its
//      catalogue are cached reads), so the HTML is the heading and the
//      checkout skeleton: the cart lives in the browser, so the server
//      can't show it (Checkout explains the hydration).
//   2. A shop added after the build: the heading and the skeleton from the
//      Suspense fallback first, then the same content streams in.
//   3. In the browser, Checkout reads the saved cart and shows the summary
//      and form, an empty state, or (after placing) "Order received".
// The page's words reach the browser in their own provider with only the
// `Checkout` group, so other pages don't carry them. Checkout pages are
// `noindex`: there's nothing on them for a search engine.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { BreadcrumbSkeleton } from "@/components/ui/breadcrumb";
import { toCartProducts } from "@/features/cart/cart-products";
import { ShopBreadcrumb } from "@/features/catalog/components/shop-breadcrumb";
import { shopPath } from "@/features/catalog/paths";
import { getCatalogue } from "@/features/catalog/server/catalogue";
import { getShop } from "@/features/catalog/server/shops";
import { Checkout } from "@/features/checkout/components/checkout";
import { CheckoutSkeleton } from "@/features/checkout/components/checkout-skeleton";
import { getPathname } from "@/features/i18n/navigation";
import { publicEnv } from "@/lib/env/public";

type Props = PageProps<"/[locale]/store/[shop]/checkout">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Checkout");
  return { title: t("metaTitle"), robots: { index: false, follow: false } };
}

export default function CheckoutPage({ params }: Props) {
  const t = useTranslations("Checkout");
  return (
    <>
      <Suspense fallback={<BreadcrumbSkeleton />}>
        <CheckoutTrail params={params} />
      </Suspense>
      <h1 className="font-display text-display-md">{t("title")}</h1>
      <Suspense
        fallback={<CheckoutSkeleton label={t("loading")} className="mt-6" />}
      >
        <CheckoutContent params={params} />
      </Suspense>
    </>
  );
}

// All shops / the shop / Checkout. Its own boundary: it needs the shop's
// name, and the heading below it doesn't wait for anything.
async function CheckoutTrail({ params }: Pick<Props, "params">) {
  const [shop, t] = await Promise.all([
    getShop((await params).shop),
    getTranslations("Checkout"),
  ]);
  // An unknown shop: CheckoutContent below answers with notFound().
  return shop ? <ShopBreadcrumb shop={shop} page={t("title")} /> : null;
}

async function CheckoutContent({ params }: Pick<Props, "params">) {
  const { shop: slug } = await params;
  const [shop, catalogue, locale, messages] = await Promise.all([
    getShop(slug),
    getCatalogue(slug),
    getLocale(),
    getMessages(),
  ]);
  if (!shop || !catalogue) notFound();

  return (
    <NextIntlClientProvider messages={{ Checkout: messages.Checkout }}>
      <Checkout
        className="mt-6"
        shopSlug={shop.slug}
        shopName={shop.name}
        shopHref={getPathname({ href: shopPath(shop.slug), locale })}
        products={toCartProducts(catalogue, {
          locale,
          supabaseUrl: publicEnv.NEXT_PUBLIC_SUPABASE_URL,
        })}
      />
    </NextIntlClientProvider>
  );
}
