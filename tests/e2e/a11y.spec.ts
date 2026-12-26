// Accessibility: axe on every main page and the two overlays, in the light
// and the dark theme, at each width. Story tests already run axe on every
// component alone; this checks them put together on real pages (headings,
// landmarks, duplicate ids, contrast against the real backgrounds).
//
// The theme: the app follows the system's setting until the shopper picks
// one (next-themes, defaultTheme "system"), so emulating the system's
// colour scheme is enough, and `data-theme` on <html> proves it took.
//
// Settled pages only: axe measures contrast at the moment it runs. Seen
// 12 Dec 2026: the home page's theme switch failed colour-contrast twice in
// 66 runs, on its "System" segment, which fills in after hydration with a
// short colour transition; axe had caught it on its way. So each page waits
// for its hydrated state, and the browser asks for reduced motion: the app's
// reduced-motion rule makes transitions instant, so axe sees the colours a
// shopper sees at rest. Motion itself isn't something axe checks.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { CATEGORY, PRODUCT, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

/** WCAG 2.2 A and AA, the level SPEC §8 asks for. */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_TAGS)
    .analyze();
  // One line per problem, so the report says what and where at a glance.
  const found = violations.flatMap((v) =>
    v.nodes.map((n) => `${v.id}: ${n.target.join(" ")} (${v.help})`),
  );
  expect(found).toEqual([]);
}

/** A page with something in the cart, so checkout shows its form. */
async function addToCart(page: Page) {
  await page.goto(SHOP.path);
  const add = page.getByRole("button", {
    name: `Add ${PRODUCT.name} to cart`,
  });
  await expectHydrated(add);
  await add.click();
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Cart, 1 item" }),
  ).toBeVisible();
}

const pages: {
  name: string;
  open: (page: Page) => Promise<void>;
}[] = [
  {
    name: "home",
    open: async (page) => {
      await page.goto("/");
      // exact: the hero's "Visit Kesari Oven" would match too.
      await expect(
        page.getByRole("link", { name: SHOP.name, exact: true }),
      ).toBeVisible();
      // The theme switch marks "System" only after hydration.
      await expect(page.getByRole("radio", { name: "System" })).toBeChecked();
    },
  },
  {
    name: "privacy policy",
    open: async (page) => {
      await page.goto("/privacy");
      await expect(
        page.getByRole("heading", { level: 1, name: "Privacy policy" }),
      ).toBeVisible();
    },
  },
  {
    name: "shop",
    open: async (page) => {
      await page.goto(SHOP.path);
      await expect(
        page.getByRole("link", { name: PRODUCT.name }),
      ).toBeVisible();
    },
  },
  {
    name: "category",
    open: async (page) => {
      await page.goto(CATEGORY.path);
      await expect(
        page.getByRole("link", { name: PRODUCT.name }),
      ).toBeVisible();
    },
  },
  {
    name: "search with a match",
    open: async (page) => {
      await page.goto(`${SHOP.path}?q=pav`);
      await expect(
        page.getByRole("link", { name: PRODUCT.name }),
      ).toBeVisible();
    },
  },
  {
    name: "search with no match",
    open: async (page) => {
      await page.goto(`${SHOP.path}?q=zzzz`);
      await expect(
        page.getByRole("button", { name: "Clear search and filters" }),
      ).toBeVisible();
    },
  },
  {
    name: "product",
    open: async (page) => {
      await page.goto(PRODUCT.path);
      await expect(
        page.getByRole("button", { name: "Add to cart" }),
      ).toBeVisible();
    },
  },
  {
    name: "quick view (open)",
    open: async (page) => {
      await page.goto(SHOP.path);
      const card = page.getByRole("link", { name: PRODUCT.name });
      await expectHydrated(card);
      await card.click();
      await expect(
        page.getByRole("dialog", { name: PRODUCT.name }),
      ).toBeVisible();
    },
  },
  {
    name: "cart sheet (open)",
    open: async (page) => {
      await addToCart(page);
      await page
        .getByRole("banner")
        .getByRole("button", { name: "Cart, 1 item" })
        .click();
      await expect(
        page.getByRole("dialog", { name: "Your cart" }),
      ).toBeVisible();
    },
  },
  {
    name: "checkout with an empty cart",
    open: async (page) => {
      await page.goto(`${SHOP.path}/checkout`);
      await expect(
        page.getByRole("heading", { name: "Your cart is empty" }),
      ).toBeVisible();
    },
  },
  {
    name: "checkout form",
    open: async (page) => {
      await addToCart(page);
      await page.goto(`${SHOP.path}/checkout`);
      await expect(page.getByRole("button", { name: "Pay ₹40" })).toBeVisible();
    },
  },
  {
    // A malformed token is "not found" before any database read, so this
    // works without the secret key (CI has none).
    name: "order not found",
    open: async (page) => {
      await page.goto(`${SHOP.path}/order/not-a-real-order`);
      await expect(
        page.getByRole("heading", { name: "We couldn’t find this order" }),
      ).toBeVisible();
    },
  },
  {
    name: "owner sign-in",
    open: async (page) => {
      await page.goto("/admin/login");
      await expectHydrated(page.getByRole("button", { name: "Sign in" }));
    },
  },
];

for (const theme of ["light", "dark"] as const) {
  test.describe(`${theme} theme`, () => {
    test.use({
      colorScheme: theme,
      contextOptions: { reducedMotion: "reduce" },
    });

    for (const { name, open } of pages) {
      test(`${name} has no axe violations`, async ({ page }) => {
        await open(page);
        await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
        await expectNoViolations(page);
      });
    }
  });
}
