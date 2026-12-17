// The "not found" page for notFound() calls inside the app: an unknown shop
// reached by an in-app navigation, later an unknown product or order. It
// renders inside the root layout, so the theme, fonts and language apply;
// it has no shop header, because the shop itself may be what's missing.
// URLs that match no route at all get app/global-not-found.tsx instead.
//
// Next.js adds `<meta name="robots" content="noindex">`. Reached through
// notFound() while streaming, the status is 200, which only the browser's
// router sees; links opened directly get a real 404 from src/proxy.ts.
import type { Metadata } from "next";
import { useLocale, useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { getPathname } from "@/features/i18n/navigation";
import { NotFoundView } from "@/features/shell/components/not-found-view";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("NotFound");
  return { title: t("metaTitle") };
}

export default function NotFound() {
  const t = useTranslations("NotFound");
  const locale = useLocale();

  return (
    <NotFoundView
      title={t("title")}
      description={t("description")}
      home={{
        label: t("home", { app: site.name }),
        href: getPathname({ href: "/", locale }),
      }}
    />
  );
}
