// Browsing the storefront like a shopper, at each width in
// playwright.config.ts (phone, tablet, laptop).
//
// Locators use roles and names (what a screen reader hears), never CSS
// classes or test ids: a test that can't find "Add Ladi pav to cart" by its
// name means a shopper using a screen reader can't either. getByRole also
// skips hidden elements, which matters here: with Cache Components, Next.js
// keeps a page you left in the DOM, hidden, to show it again as it was.
import { expect, test } from "@playwright/test";
import { CATEGORY, PRODUCT, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

test("the home page lists the shops and opens one", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "The shop down your road, now open online.",
  );

  const shops = page.getByRole("region", { name: "Shops open now" });
  await shops.getByRole("link", { name: SHOP.name }).click();

  await expect(page).toHaveURL(SHOP.path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(SHOP.name);
});

// The header shows the app's name on every shop page, so the breadcrumb is
// the way back up: product → category → shop → the home page's shops.
test("the breadcrumb and the header lead back out of a shop", async ({
  page,
}) => {
  await page.goto(PRODUCT.path);
  const trail = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(trail.getByRole("listitem")).toHaveText([
    /All shops/,
    new RegExp(SHOP.name),
    new RegExp(CATEGORY.name),
    PRODUCT.name,
  ]);
  const shopLink = trail.getByRole("link", { name: SHOP.name, exact: true });
  await expectHydrated(shopLink);
  await shopLink.click();
  await expect(page).toHaveURL(SHOP.path);
  // On its own page the shop ends the trail: plain text, not a link.
  await expect(trail.getByRole("listitem").last()).toHaveText(SHOP.name);
  await expect(trail.getByRole("link", { name: SHOP.name })).toHaveCount(0);

  await trail.getByRole("link", { name: "All shops" }).click();
  await expect(page).toHaveURL("/#shops");
  await expect(
    page.getByRole("region", { name: "Shops open now" }),
  ).toBeInViewport();

  // And the app's name in the shop's header goes home.
  await page.goto(CATEGORY.path);
  const home = page
    .getByRole("banner")
    .getByRole("link", { name: "OneGlitch" });
  await expectHydrated(home);
  await home.click();
  await expect(page).toHaveURL("/");
});

test("the footer opens the legal pages, and each marks itself", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Legal" })
    .getByRole("link", { name: "Refunds and cancellations" })
    .click();

  await expect(page).toHaveURL("/refunds");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Refunds and cancellations",
  );
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Refunds and cancellations" }),
  ).toHaveAttribute("aria-current", "page");
  // Two lists of legal links, two different landmark names.
  await expect(
    page.getByRole("navigation", { name: "Legal pages", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Legal", exact: true }),
  ).toHaveCount(1);
});

test("a category has its own page and marks itself in the menu", async ({
  page,
}) => {
  await page.goto(SHOP.path);
  const categories = page.getByRole("navigation", { name: "Categories" });
  await categories.getByRole("link", { name: CATEGORY.name }).click();

  await expect(page).toHaveURL(CATEGORY.path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    CATEGORY.name,
  );
  await expect(
    categories.getByRole("link", { name: CATEGORY.name }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("link", { name: PRODUCT.name })).toBeVisible();
});

test("search filters the shop's own page, lives in the URL and survives a reload", async ({
  page,
}) => {
  await page.goto(SHOP.path);
  const search = page.getByRole("searchbox", { name: "Search this shop" });
  await expectHydrated(search);

  // Results on the same page, as you type; the URL follows after a pause.
  await search.fill("pav");
  await expect(page.getByRole("link", { name: PRODUCT.name })).toBeVisible();
  await expect(page).toHaveURL(`${SHOP.path}?q=pav`);
  await expect(
    page.getByRole("status").filter({ hasText: "product" }),
  ).toHaveText(/^\d+ products?$/);

  // Filters apply from their sheet, at once.
  await page.getByRole("button", { name: "Filters" }).click();
  await page.getByRole("checkbox", { name: "In stock only" }).check();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(`${SHOP.path}?q=pav&available=1`);

  // The URL is the state: a reload (or a shared link) shows the same.
  await page.reload();
  await expect(search).toHaveValue("pav");
  await expect(
    page.getByRole("button", { name: "Filters 1 filter on" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: PRODUCT.name })).toBeVisible();

  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(search).toHaveValue("");
  await expect(page).toHaveURL(`${SHOP.path}?available=1`);

  // An old search-page link lands on the page that searches now.
  await page.goto(`${SHOP.path}/search?q=pav&category=${CATEGORY.slug}`);
  await expect(page).toHaveURL(`${CATEGORY.path}?q=pav`);
  await expect(
    page.getByRole("searchbox", { name: `Search ${CATEGORY.name}` }),
  ).toHaveValue("pav");
});

// Seen on the live site: Next.js keeps the shop
// page you leave and shows it again with its state. Under the clean shop
// link it came back still filtered by what was typed before.
test("a search doesn't follow the shopper back to the clean shop link", async ({
  page,
}) => {
  await page.goto(SHOP.path);
  const search = page.getByRole("searchbox", { name: "Search this shop" });
  await expectHydrated(search);
  await search.fill("pav");
  await expect(page).toHaveURL(`${SHOP.path}?q=pav`);

  await page
    .getByRole("navigation", { name: "Categories" })
    .getByRole("link", { name: CATEGORY.name })
    .click();
  await expect(page).toHaveURL(CATEGORY.path);
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: SHOP.name, exact: true })
    .click();

  await expect(page).toHaveURL(SHOP.path);
  await expect(search).toHaveValue("");
  // The shelves are back: the category headings only they have.
  await expect(
    page.getByRole("heading", { level: 2, name: CATEGORY.name }),
  ).toBeVisible();
});

test("a product's own page shows it in full", async ({ page }) => {
  // A fresh load of a product URL is the full page, not the quick view.
  await page.goto(PRODUCT.path);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    PRODUCT.name,
  );
  await expect(page.getByRole("main")).toContainText(PRODUCT.price);
  await expect(page.getByRole("button", { name: "Add to cart" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: CATEGORY.name })
    .click();
  await expect(page).toHaveURL(CATEGORY.path);
});

// The quick view is an intercepting route: the URL becomes the product's,
// the grid stays underneath. Regression tests for two bugs found by hand
// (BUGS 2026-12-08): focus fell to <body> on close, and a second open of
// the same product changed the URL but showed nothing.
test("the quick view opens over the grid, closes three ways, and reopens", async ({
  page,
}) => {
  await page.goto(SHOP.path);
  const card = page.getByRole("link", { name: PRODUCT.name });
  const quickView = page.getByRole("dialog", { name: PRODUCT.name });

  // 1. By keyboard; Escape closes and focus goes back to the card. (Before
  //    hydration a link is a plain link: it would load the full page.)
  await expectHydrated(card);
  await card.focus();
  await page.keyboard.press("Enter");
  await expect(quickView).toBeVisible();
  await expect(page).toHaveURL(PRODUCT.path);
  await expect(
    quickView.getByRole("link", { name: "See full details" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(quickView).toBeHidden();
  await expect(page).toHaveURL(SHOP.path);
  await expect(card).toBeFocused();

  // 2. The same product again: it must open (the second bug); × closes.
  await card.click();
  await expect(quickView).toBeVisible();
  await quickView.getByRole("button", { name: "Close" }).click();
  await expect(quickView).toBeHidden();
  await expect(page).toHaveURL(SHOP.path);
  await expect(card).toBeFocused();

  // 3. And once more; the browser's Back button closes it too.
  await card.click();
  await expect(quickView).toBeVisible();
  await page.goBack();
  await expect(quickView).toBeHidden();
  await expect(page).toHaveURL(SHOP.path);
});
