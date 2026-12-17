// Teaches TypeScript our locales and message keys, so a typo in
// t("NotFound.titel") or a locale we don't have is a type error, not a
// blank on the page. English is the reference: every other language's file
// must have the same keys (checked when Step 37 adds them).
import type messages from "./messages/en.json";
import type { routing } from "./routing";

declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
