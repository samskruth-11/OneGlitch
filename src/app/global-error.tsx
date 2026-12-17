"use client";

// The last-resort error page: shown only when the root layout itself fails,
// so it replaces the whole document and must bring its own <html>, <body>,
// styles, fonts and theme (node_modules/next/dist/docs: error.js, "Global
// Error"). It can't export metadata (it's a Client Component), so the title
// is React's <title> element.
//
// It's rare by design: the root layout does almost nothing that can fail.
// Errors in pages and nested layouts go to app/error.tsx instead, which
// keeps the root layout.
import { site } from "@/config/site";
import { ThemeProvider } from "@/features/theme/components/theme-provider";
import { ErrorView, useLogError } from "@/features/shell/components/error-view";
import { fontVariables } from "@/styles/fonts";
import "./globals.css";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useLogError(error, "App");

  return (
    // The same attributes as the root layout, so the theme script and fonts
    // behave as on every other page.
    <html
      lang="en"
      className={`${fontVariables} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col items-center justify-center px-4">
        {/* One string: <title> takes text only, not several children. */}
        <title>{`Something went wrong · ${site.name}`}</title>
        <ThemeProvider>
          <main>
            <ErrorView
              title="Something went wrong"
              description={`${site.name} didn’t load. Check your connection and try again.`}
              onRetry={retry}
            />
          </main>
        </ThemeProvider>
      </body>
    </html>
  );
}
