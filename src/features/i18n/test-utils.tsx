// For tests of components that read text with useTranslations: renders them
// inside the same provider the root layout uses, with the real English
// messages, so a test checks the words a shopper actually sees.
import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import messages from "./messages/en.json";

export function IntlProvider({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

/** render() wrapped in the English messages. */
export function renderWithIntl(ui: ReactNode) {
  return render(ui, { wrapper: IntlProvider });
}
