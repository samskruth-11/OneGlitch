// Next.js's development-only checks, on the dev server (`next dev`, the
// "next-dev" project in playwright.config.ts).
//
// Some of Next.js's checks run only in development: hydration mismatches,
// and the Instant Navigation validation (for example "URL data in
// generateMetadata()", BUGS 2026-12-08), which `next build` passes without
// a word. In `next dev` they show as an issue count on the Next.js dev
// tools button (bottom left) and as console errors. Each test loads one
// kind of page and fails if either appears.
//
// What it looks for: the dev tools live in a <nextjs-portal> element's
// shadow root (Playwright's locators see into open shadow roots). Its
// issues button carries `data-issues-tab="errors"` and the label "Open 1
// issue"; that's Next.js's markup, read from the installed dev tools, so a
// Next.js upgrade may change it. The test first waits for the dev tools
// button itself, so a renamed overlay fails loudly instead of passing.
// Seen to fail: a `Date.now()` added to AddToCart's markup gave "Open 1
// issue" and a hydration-mismatch console error on all four pages.
//
// No `page.route()` here: intercepting requests makes Chromium send
// `cache-control: no-cache`, and Next.js then skips the Instant Navigation
// validation (installed guide: testing/playwright.md).
import { expect, test, type Page } from "@playwright/test";
import { CATEGORY, PRODUCT, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

/**
 * How long to watch after the page is quiet. Issues are reported shortly
 * after hydration (within the first second when seen); checking for
 * something *not* appearing needs a window, so this is a deliberate wait,
 * not a guess at when something is ready.
 */
const WATCH_MS = 2_000;

function collectConsoleErrors(page: Page) {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text().slice(0, 300));
  });
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

async function expectNoDevIssues(page: Page, consoleErrors: string[]) {
  const devTools = page.locator("nextjs-portal [data-nextjs-dev-tools-button]");
  await expect(
    devTools,
    "the Next.js dev tools should be on the page",
  ).toHaveCount(1);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(WATCH_MS);
  await expect(
    page.locator('nextjs-portal [data-issues-tab="errors"]'),
    "the Next.js dev tools report an issue: open this page in `npm run dev`",
  ).toHaveCount(0);
  expect(consoleErrors).toEqual([]);
}

const pages = [
  // The landing page has two client islands (the try-it board and the
  // theme controls) that must hydrate cleanly.
  { name: "home", path: "/" },
  { name: "privacy policy", path: "/privacy" },
  { name: "shop", path: SHOP.path },
  { name: "category", path: CATEGORY.path },
  { name: "product", path: PRODUCT.path },
  // A shared search link: the query is read after hydration, on the shop
  // page itself, so a mismatch here would show as a hydration error.
  { name: "search", path: `${SHOP.path}?q=pav` },
];

for (const { name, path } of pages) {
  test(`the ${name} page has no Next.js dev issues`, async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoDevIssues(page, consoleErrors);
  });
}

test("the quick view has no Next.js dev issues", async ({ page }) => {
  const consoleErrors = collectConsoleErrors(page);
  await page.goto(SHOP.path);
  const card = page.getByRole("link", { name: PRODUCT.name });
  await expectHydrated(card);
  await card.click();
  await expect(page.getByRole("dialog", { name: PRODUCT.name })).toBeVisible();
  await expectNoDevIssues(page, consoleErrors);
});
