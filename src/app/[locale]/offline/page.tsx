// The offline page: what the service worker (public/sw.js) shows when a
// page can't load for lack of a connection. The worker saves one copy per
// language at install (/offline, /kn/offline…) and serves it at the URL of
// the page that failed. Prerendered per language, like the other pages, so
// the saved copy is the same HTML every shopper gets.
//
// Not for search engines (`noindex`) and not in the sitemap: it's never a
// page anyone should land on from a link.
import type { Metadata } from "next";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { getPathname } from "@/features/i18n/navigation";
import { OfflineView } from "@/features/pwa/components/offline-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Offline");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default function OfflinePage() {
  const t = useTranslations("Offline");
  const locale = useLocale();

  return (
    <OfflineView
      title={t("title")}
      description={t("description")}
      notes={{
        cart: t("cart"),
        pages: t("pages"),
        needsConnection: t("needsConnection"),
      }}
      retryLabel={t("retry")}
      home={{
        label: t("home", { app: site.name }),
        href: getPathname({ href: "/", locale }),
      }}
    />
  );
}
