// The order status page (/store/kesari-oven/order/<view_token>, Step 30):
// where the order is, kept live while it's open.
//
// Rendering, in order:
//   1. Never prerendered: the token is the key and the status changes, so
//      the content reads the database on every request, inside Suspense
//      (the skeleton shows first).
//   2. loadOrderStatus checks the token's shape, then reads order_status
//      through the admin client. Unknown token, or an order from another
//      shop than the URL's → "We couldn't find this order" (an empty state
//      in the shop's frame). Database down → thrown, so the shop's
//      error.tsx offers "Try again".
//   3. Found → LiveOrderStatus (a Client Component) with the status, the
//      token and the order's Realtime topic (a hash of the token, worked
//      out here); from then on the browser keeps it live.
// noindex: an order page is private to whoever has the link.
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { PackageSearch } from "lucide-react";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import { BreadcrumbSkeleton } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ShopBreadcrumb } from "@/features/catalog/components/shop-breadcrumb";
import { shopPath } from "@/features/catalog/paths";
import { getShop } from "@/features/catalog/server/shops";
import { getPathname } from "@/features/i18n/navigation";
import { LiveOrderStatus } from "@/features/orders/components/live-order-status";
import { OrderStatusSkeleton } from "@/features/orders/components/order-status-skeleton";
import { loadOrderStatus } from "@/features/orders/load-order-status";
import { orderTopic } from "@/features/orders/order-topic";
import { readOrderStatus } from "@/features/orders/server/order-status-store";

type Props = PageProps<"/[locale]/store/[shop]/order/[token]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { shop: slug } = await params;
  const [t, shop] = await Promise.all([
    getTranslations("Order"),
    getShop(slug),
  ]);
  return {
    title: t("metaTitle", { shop: shop?.name ?? "" }),
    robots: { index: false, follow: false },
  };
}

export default function OrderPage({ params }: Props) {
  const t = useTranslations("Order");
  return (
    <Suspense
      fallback={
        <>
          <BreadcrumbSkeleton />
          <OrderStatusSkeleton label={t("loading")} />
        </>
      }
    >
      <OrderContent params={params} />
    </Suspense>
  );
}

async function OrderContent({ params }: Pick<Props, "params">) {
  // Prerendering stops here, so the database is only read for a real
  // request. Without it, Next.js's extra render in development started the
  // read and then cut it off, logging "order_status failed" with no code.
  await connection();
  const { shop: slug, token } = await params;
  const [result, shop, locale, messages, t] = await Promise.all([
    loadOrderStatus(token, readOrderStatus),
    getShop(slug),
    getLocale(),
    getMessages(),
    getTranslations("Order"),
  ]);
  const shopHref = getPathname({ href: shopPath(slug), locale });
  // All shops / the shop / Your order: the way back to the shop from here.
  // The URL's shop always exists (the proxy and the layout answer 404
  // otherwise); the check keeps the types honest.
  const trail = shop && <ShopBreadcrumb shop={shop} page={t("crumb")} />;

  if (result.kind === "unavailable") {
    throw new Error("The order's status couldn't be read");
  }
  if (result.kind === "not_found" || result.status.shop.slug !== slug) {
    return (
      <>
        {trail}
        <EmptyState
          titleAs="h1"
          icon={<PackageSearch />}
          title={t("notFoundTitle")}
          description={t("notFoundDescription")}
          action={
            <Button asChild variant="outline">
              <Link href={shopHref}>{t("notFoundAction")}</Link>
            </Button>
          }
        />
      </>
    );
  }

  return (
    <>
      {trail}
      <NextIntlClientProvider messages={{ Order: messages.Order }}>
        <LiveOrderStatus
          token={token}
          topic={orderTopic(token)}
          initial={result.status}
          shopHref={shopHref}
        />
      </NextIntlClientProvider>
    </>
  );
}
