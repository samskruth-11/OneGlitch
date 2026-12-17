// next-intl's per-request settings: which locale this render is in and the
// messages (UI text) for it. next-intl calls this whenever a Server
// Component asks for text (getTranslations) or for the locale.
//
// Where the locale comes from, in order:
//   1. An explicit one, when code asks for it: getTranslations({ locale })
//      (pages outside `[locale]`, like the global 404, and route handlers).
//   2. Otherwise the `[locale]` root param from next/root-params. Unlike
//      reading request headers, this keeps pages static: Next.js knows the
//      value at build time from the root layout's generateStaticParams.
//   3. Anything that isn't one of our locales falls back to the default,
//      so a stray value can never load a file that doesn't exist.
import { locale as rootLocale } from "next/root-params";
import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { routing } from "./routing";

export default getRequestConfig(async ({ locale }) => {
  const requested = locale ?? (await rootLocale());
  const resolved = hasLocale(routing.locales, requested)
    ? requested
    : routing.defaultLocale;

  return {
    locale: resolved,
    messages: (await import(`./messages/${resolved}.json`)).default,
  };
});
