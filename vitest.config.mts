import path from "node:path";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";
import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";

// All tests, as two Vitest "projects":
//
//   unit       vitest.unit.config.mts: logic and components in jsdom.
//              `npm test` runs that file on its own (faster, needs nothing).
//   storybook  Every story, rendered in real Chromium (Playwright, headless).
//              A story passes when it renders without an error, its `play`
//              steps pass (if it has any) and axe finds no accessibility
//              violations (`a11y: { test: "error" }` in .storybook/preview.tsx).
//              `npm run test:storybook`; also the "Run tests" button in
//              Storybook, which only looks for a file named vitest.config.*.
//
// Environment: Storybook's Next.js plugin loads next.config.ts, which checks
// the public environment values (src/lib/env/public.ts). Under Vitest, Next
// skips .env.local on purpose (tests should be reproducible), so the check
// would fail. Read the public NEXT_PUBLIC_ values from the .env files the
// way Vite does; values already set in the environment (CI) win. Secrets are
// never read here: only the NEXT_PUBLIC_ prefix.
const publicEnv = loadEnv("test", process.cwd(), "NEXT_PUBLIC_");
for (const [key, value] of Object.entries(publicEnv)) {
  process.env[key] ??= value;
}

export default defineConfig({
  test: {
    projects: [
      "./vitest.unit.config.mts",
      {
        // Reads .storybook/main.ts (framework, Tailwind plugin) and turns
        // each story into a test.
        plugins: [
          storybookTest({
            configDir: path.join(import.meta.dirname, ".storybook"),
          }),
        ],
        test: {
          name: "storybook",
          browser: {
            enabled: true,
            headless: true,
            provider: playwright(),
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
