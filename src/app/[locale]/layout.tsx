// The root layout: the <html> and <body> of every page. It sits inside
// `[locale]`, so the language is a "root param": any Server Component can
// read it with `locale()` from next/root-params, and next-intl's message
// loader does (src/features/i18n/request.ts).
//
// How a request reaches it, in order:
//   1. src/proxy.ts runs next-intl's proxy: /store/kesari-oven is rewritten to
//      /en/store/kesari-oven inside the server (the address bar keeps the short
//      URL); a request for /en/... is redirected to the short URL.
//   2. generateStaticParams lists the locales, so every page is prerendered
//      once per language at build time.
//   3. A value that isn't one of our locales (a request that skipped the
//      proxy, like /humans.txt: paths with a file extension skip it, and no
//      file route serves that one) calls notFound().
//   4. NextIntlClientProvider passes the locale and messages to Client
//      Components; Server Components read them on the server.
//   5. ServiceWorkerRegistration registers the offline worker (public/sw.js)
//      after load, in production. Its URL names this build, read here at
//      build time (the layout is prerendered), so each deploy installs a
//      fresh worker (src/features/pwa/service-worker-url.ts).
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { locale as rootLocale } from "next/root-params";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { routing } from "@/features/i18n/routing";
import { ServiceWorkerRegistration } from "@/features/pwa/components/service-worker-registration";
import { themeBackgrounds } from "@/features/pwa/server/theme-colours";
import {
  buildVersion,
  serviceWorkerUrl,
} from "@/features/pwa/service-worker-url";
import { ThemeProvider } from "@/features/theme/components/theme-provider";
import { publicEnv } from "@/lib/env/public";
import { fontVariables } from "@/styles/fonts";
import "../globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Metadata");
  return {
    // Base for absolute URLs in page metadata (e.g. share previews).
    metadataBase: new URL(publicEnv.NEXT_PUBLIC_SITE_URL),
    // Child pages set just their own title; the template adds the app's
    // name (src/config/site.ts), the same in every language.
    title: { default: site.name, template: `%s · ${site.name}` },
    description: t("description"),
  };
}

// The phone's status bar (and an installed app's title bar) in the page's
// background colour. It follows the system's light/dark setting: a meta tag
// can't see the theme a shopper picked in the app (data-theme).
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: themeBackgrounds.light },
    { media: "(prefers-color-scheme: dark)", color: themeBackgrounds.dark },
  ],
};

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function RootLayout({
  children,
}: LayoutProps<"/[locale]">) {
  const locale = await rootLocale();
  if (!hasLocale(routing.locales, locale)) notFound();
  // Only the text Client Components read goes to the browser; Server
  // Components read the rest on the server, so it never ships.
  const messages = await getMessages();
  const clientMessages = { Error: messages.Error, Shop: messages.Shop };
  const workerUrl = serviceWorkerUrl({
    version: buildVersion(process.env),
    locales: routing.locales,
    defaultLocale: routing.defaultLocale,
  });

  return (
    // suppressHydrationWarning: the theme script sets data-theme and
    // color-scheme on <html> before React hydrates (theme-provider.tsx).
    // It applies to <html>'s own attributes only, not to the page inside.
    <html
      lang={locale}
      className={`${fontVariables} h-full antialiased`}
      suppressHydrationWarning
    >
      {/* Font and text size come from globals.css (shared with Storybook). */}
      <body className="flex min-h-full flex-col">
        <NextIntlClientProvider messages={clientMessages}>
          <ThemeProvider>{children}</ThemeProvider>
        </NextIntlClientProvider>
        <ServiceWorkerRegistration url={workerUrl} />
      </body>
    </html>
  );
}
