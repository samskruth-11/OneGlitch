// Lighthouse CI: speed and accessibility budgets on the pages a shopper
// meets, measured on the built app. `npm run lighthouse` (after
// `npm run build`); CI runs it on every pull request.
//
// What happens, in order:
//   1. starts `next start` on a port of its own;
//   2. opens each page RUNS times as a mid-range phone on slow 4G
//      (Lighthouse's defaults: a 412 px screen, simulated 1.6 Mbps and
//      150 ms round trips, a processor slowed 4 times), each time with
//      empty caches: a first visit, the hardest case;
//   3. checks the results against the budgets below;
//   4. keeps every report in .lighthouseci/ (git-ignored). Nothing is
//      uploaded: Lighthouse CI's free "temporary public storage" would let
//      anyone with the link read them.
import { chromium } from "@playwright/test";

const PORT = 3200;
const RUNS = 3;

/** One page of each kind; the same shop as the browser tests. */
const PAGES = [
  "/",
  "/store/kesari-oven",
  "/store/kesari-oven/c/breads",
  "/store/kesari-oven/p/ladi-pav-6",
  "/store/kesari-oven/checkout",
  "/admin/login",
];

const config = {
  ci: {
    collect: {
      startServerCommand: `npm run start -- --port ${PORT}`,
      startServerReadyPattern: "Ready in",
      startServerReadyTimeout: 60_000,
      url: PAGES.map((path) => `http://localhost:${PORT}${path}`),
      numberOfRuns: RUNS,
      // The Chromium the browser tests use, so there's one browser version
      // to install and no difference between this PC and CI.
      chromePath: chromium.executablePath(),
      settings: {
        // GitHub's machines don't let Chromium set up its sandbox; the
        // browser tests run without it there too (Playwright's default).
        chromeFlags: process.env.CI
          ? "--headless=new --no-sandbox"
          : "--headless=new",
        onlyCategories: ["performance", "accessibility"],
      },
    },
    assert: {
      // SPEC §8's budgets, the same for every page. Speed varies from run
      // to run, so it's judged by the middle run; accessibility doesn't, so
      // its worst run counts.
      assertions: {
        "categories:performance": [
          "error",
          { minScore: 0.9, aggregationMethod: "median" },
        ],
        "largest-contentful-paint": [
          "error",
          { maxNumericValue: 2500, aggregationMethod: "median" },
        ],
        "cumulative-layout-shift": [
          "error",
          { maxNumericValue: 0.1, aggregationMethod: "median" },
        ],
        "categories:accessibility": [
          "error",
          { minScore: 1, aggregationMethod: "pessimistic" },
        ],
      },
    },
    upload: {
      target: "filesystem",
      outputDir: ".lighthouseci/reports",
    },
  },
};

export default config;
