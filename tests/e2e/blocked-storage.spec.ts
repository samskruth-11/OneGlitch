// A browser that refuses storage: reading `window.localStorage` throws, as
// Chrome does when a site's cookies and data are blocked. The shop must
// still open, the cart must still work (in memory, for this visit), and
// the checkout must still show its form.
//
// Never places an order: every POST is blocked, as in cart.spec.ts.
import { expect, test } from "@playwright/test";
import { PRODUCT, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

test("with storage blocked, the shop opens, the cart works and the checkout shows", async ({
  page,
  baseURL,
}) => {
  const posts: string[] = [];
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    if (new URL(request.url()).origin === new URL(baseURL!).origin) {
      posts.push(request.url());
    }
    return route.abort();
  });
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  // Before any of the page's scripts run, on every page of this test.
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException(
          "Access is denied for this document.",
          "SecurityError",
        );
      },
    });
  });

  await page.goto(SHOP.path);
  await expect(page.getByText("Something went wrong")).toHaveCount(0);

  // 1. Add from the grid: the cart counts it.
  const add = page.getByRole("button", {
    name: `Add ${PRODUCT.name} to cart`,
  });
  await expectHydrated(add);
  await add.click();
  const header = page.getByRole("banner");
  const cartButton = header.getByRole("button", { name: "Cart, 1 item" });
  await expect(cartButton).toBeVisible();

  // 2. To checkout through the cart, without a full page load: the cart is
  //    in memory only, so a reload would empty it.
  await cartButton.click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await cart.getByRole("link", { name: "Go to checkout" }).click();
  await expect(page).toHaveURL(`${SHOP.path}/checkout`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
  await expect(page.getByRole("main")).toContainText(PRODUCT.name);
  await expect(
    page.getByRole("button", { name: `Pay ${PRODUCT.price}` }),
  ).toBeVisible();

  // 3. The checkout opened directly is the empty state, not an error page.
  await page.goto(`${SHOP.path}/checkout`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Something went wrong")).toHaveCount(0);

  expect(pageErrors).toEqual([]);
  expect(posts).toEqual([]);
});
