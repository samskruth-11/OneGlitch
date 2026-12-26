// What the checkout shows before React has loaded (empty-cart-script.ts).
// The app's scripts are blocked, so the page stays as the server's HTML and
// its inline script left it: what a shopper on a slow phone looks at first.
import { expect, type Page, test } from "@playwright/test";
import { SHOP } from "./catalogue";

const CHECKOUT = `${SHOP.path}/checkout`;

test.beforeEach(async ({ page }) => {
  await page.route("**/_next/static/chunks/**/*.js", (route) => route.abort());
});

test("an empty cart says so at once, with a way back that works", async ({
  page,
}) => {
  await page.goto(CHECKOUT);
  await expect(
    page.getByRole("heading", { name: "Your cart is empty" }),
  ).toBeVisible();
  await expect(visibleText(page, "Loading checkout")).toHaveCount(0);

  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Back to the shop" }).click();
  await expect(page).toHaveURL(SHOP.path);
});

test("a saved cart shows the loading shapes, never an empty cart", async ({
  page,
}) => {
  await page.addInitScript((shop) => {
    const line = { productId: crypto.randomUUID(), quantity: 1 };
    localStorage.setItem(
      "thela-cart:v2",
      JSON.stringify({
        state: { carts: { [shop]: [line] }, legacy: {} },
        version: 2,
      }),
    );
  }, SHOP.path.split("/").at(-1)!);
  await page.goto(CHECKOUT);
  await expect(visibleText(page, "Loading checkout")).toHaveCount(1);
  await expect(visibleText(page, "Your cart is empty")).toHaveCount(0);
});

// The HTML can hold the text twice for a moment: the route's loading state,
// and the page itself, hidden until it takes that state's place.
function visibleText(page: Page, text: string) {
  return page.getByText(text).filter({ visible: true });
}
