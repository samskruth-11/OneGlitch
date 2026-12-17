// The 404 page for URLs that match no route at all (/no-such-page,
// /store/kesari-oven/nonsense) and for unknown shop links opened directly
// (src/proxy.ts rewrites those to a path nothing matches). Next.js returns
// it with status 404 and skips every layout (node_modules/next/dist/docs:
// not-found.js, "global-not-found.js"), so, like global-error.tsx, it brings
// its own <html>, <body>, styles, fonts and theme.
//
// Why it's needed: the root layout lives inside `[locale]`, so there's no
// layout above an unmatched URL to wrap a normal not-found page.
//
// Language: it's outside `[locale]`, so there's no locale to read. It uses
// the default (English) explicitly, the app's only language (DECISIONS
// 2026-12-13).
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { routing } from "@/features/i18n/routing";
import { NotFoundView } from "@/features/shell/components/not-found-view";
import { ThemeProvider } from "@/features/theme/components/theme-provider";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

const locale = routing.defaultLocale;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: "NotFound" });
  return {
    title: `${t("metaTitle")} · ${site.name}`,
    robots: { index: false, follow: false },
  };
}

export default async function GlobalNotFound() {
  const t = await getTranslations({ locale, namespace: "NotFound" });

  return (
    // The same attributes as the root layout, so the theme script and fonts
    // behave as on every other page.
    <html
      lang={locale}
      className={`${fontVariables} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col">
        <ThemeProvider>
          <NotFoundView
            title={t("title")}
            description={t("description")}
            home={{ label: t("home", { app: site.name }), href: "/" }}
          />
        </ThemeProvider>
      </body>
    </html>
  );
}
