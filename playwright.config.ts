import { defineConfig, devices } from "@playwright/test";

// End-to-end tests (Playwright): the real app in real Chromium, driven the
// way a shopper uses it. `npm run test:e2e`; CI runs them after the build.
//
// Two servers, started by Playwright before the tests and stopped after:
//   - the built app (`next start`): what Vercel serves, so the smoke and axe
//     tests check the real thing. Needs `npm run build` first.
//   - the dev server (`next dev`): only for tests/e2e/dev-checks.spec.ts,
//     because some Next.js checks run only in development. Next.js 16 keeps
//     dev output in .next/dev, so both can run from one folder at once.
// Own ports (not 3000), so a dev server already running on the PC is never
// mistaken for ours.
//
// Every test reads the live catalogue (public, read-only). None places an
// order: CI has no secret key and must not write to the database.
const CI = Boolean(process.env.CI);
const PROD_URL = "http://localhost:3100";
const DEV_URL = "http://localhost:3101";

/** The three widths from SPEC §8: a phone, a tablet, a laptop. */
const widths = [
  { name: "phone", width: 375, height: 812, mobile: true },
  { name: "tablet", width: 768, height: 1024, mobile: true },
  { name: "laptop", width: 1280, height: 800, mobile: false },
] as const;

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  // A stray test.only must not make CI run (and pass) one test.
  forbidOnly: CI,
  // One retry in CI, so a network blip against the live database doesn't
  // fail a pull request; the report still marks the test "flaky".
  retries: CI ? 1 : 0,
  reporter: CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    // A click or fill that can't find its element fails after 10 s, not
    // at the 30 s test timeout, so a failing run says where it stuck sooner.
    actionTimeout: 10_000,
    // Recorded on the retry only: a step-by-step replay of what failed.
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    ...widths.map(({ name, width, height, mobile }) => ({
      name,
      testIgnore: /dev-checks/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: PROD_URL,
        viewport: { width, height },
        // Phone and tablet: touch, and the page's meta viewport is honoured.
        isMobile: mobile,
        hasTouch: mobile,
      },
    })),
    {
      name: "next-dev",
      testMatch: /dev-checks/,
      // The dev server compiles each page on its first visit (seconds,
      // more on CI), so this project gets longer limits.
      timeout: 120_000,
      expect: { timeout: 30_000 },
      use: { ...devices["Desktop Chrome"], baseURL: DEV_URL },
    },
  ],
  webServer: [
    {
      command: "npm run start -- --port 3100",
      url: PROD_URL,
      reuseExistingServer: !CI,
      timeout: 60_000,
    },
    {
      command: "npm run dev -- --port 3101",
      url: DEV_URL,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
  ],
});
