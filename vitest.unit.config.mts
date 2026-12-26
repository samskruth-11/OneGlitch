import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// Unit and component tests: logic and components in a simulated browser
// (jsdom). Fast, no real browser, no Storybook, no environment values.
// `npm test` runs this file directly; vitest.config.mts also lists it as
// the "unit" project next to the story tests.
//
// Set up as in the installed Next.js guide
// (node_modules/next/dist/docs/app/guides/testing/vitest.md), except that the
// guide's vite-tsconfig-paths plugin isn't needed: Vite now reads the `@/`
// alias from tsconfig.json itself.
export default defineConfig({
  // Compiles JSX in tests.
  plugins: [react()],
  resolve: { tsconfigPaths: true },
  test: {
    name: "unit",
    environment: "jsdom",
    setupFiles: ["./vitest.setup.ts"],
    // Tests live next to the code they cover, including the Edge Functions'
    // runtime-free handlers and the repo's Node scripts (those set
    // `// @vitest-environment node`). Playwright's e2e tests (tests/e2e) run
    // separately and are not picked up here.
    include: [
      "src/**/*.test.{ts,tsx}",
      "supabase/functions/**/*.test.ts",
      "scripts/**/*.test.mts",
    ],
    // next-intl imports "next/navigation" without a file extension, which
    // Node's ESM loader can't resolve; letting Vite bundle next-intl for the
    // tests resolves it the way Next.js does.
    server: { deps: { inline: ["next-intl"] } },
  },
});
