// Which languages Thela speaks and how they show in the URL. One source of
// truth: the proxy, the root layout, links and the message loader read it.
//
// English only, by decision (DECISIONS 2026-12-13): no language switcher.
// next-intl stays for what it gives one language too: every word in one
// typed file (messages/en.json), plurals, and dates and rupees formatted
// with Intl. `localePrefix: "as-needed"`: English, the default, has no
// prefix (/store/kesari-oven), so URLs carry no language at all.
import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en"],
  defaultLocale: "en",
  localePrefix: "as-needed",
  // No NEXT_LOCALE cookie: with one language there's nothing to remember,
  // and a cookie on every response is one we'd have to justify.
  localeCookie: false,
});

export type Locale = (typeof routing.locales)[number];
