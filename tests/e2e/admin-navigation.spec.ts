// The owner's admin, signed in, on a production build: coming back to
// "Your shops" is instant (item 6, 14 Dec 2026), and the orders board's
// page (a keyset cursor in the URL) survives Next, Back and a refresh.
//
// Item 6 was: from a shop's Orders, the link (or Back) to "Your shops"
// showed the "Loading your shops" skeleton until a server render came back,
// seconds on the live site. The list now has a cache lifetime ("use cache:
// private"), so it's in the prefetched App Shell. The check below watches
// the page from the click on and fails if that skeleton ever appears.
//
// Needs a real owner's sign-in, which CI doesn't have: the tests skip
// unless E2E_OWNER_EMAIL and E2E_OWNER_PASSWORD are set (the demo owner's,
// set by whoever runs them; never in the repo). Laptop width only.
import { expect, test, type Page } from "@playwright/test";

const email = process.env.E2E_OWNER_EMAIL;
const password = process.env.E2E_OWNER_PASSWORD;
const SHOP = "kesari-oven";

test.beforeEach(async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "laptop", "one width is enough");
  test.skip(!email || !password, "needs E2E_OWNER_EMAIL and _PASSWORD");
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email!);
  await page.getByLabel("Password").fill(password!);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Your shops" })).toBeVisible();
});

/** Records whether a "Loading your shops" skeleton is ever shown. */
async function watchForShopsSkeleton(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { sawSkeleton: boolean };
    w.sawSkeleton = false;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Loading your shops"]'))
        w.sawSkeleton = true;
    }).observe(document.body, { subtree: true, childList: true });
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { sawSkeleton: boolean }).sawSkeleton,
    );
}

const shopsCard = (page: Page) =>
  page.getByRole("link", { name: "Orders" }).filter({ visible: true });

test("'Your shops' comes back at once from a shop's orders", async ({
  page,
}) => {
  await shopsCard(page).click();
  await expect(page.getByRole("table")).toBeVisible();

  const sawSkeleton = await watchForShopsSkeleton(page);
  await page.getByRole("link", { name: "Your shops" }).click();
  await expect(shopsCard(page)).toBeVisible();
  expect(await sawSkeleton()).toBe(false);

  await shopsCard(page).click();
  await expect(page.getByRole("table")).toBeVisible();
  const sawOnBack = await watchForShopsSkeleton(page);
  await page.goBack();
  await expect(shopsCard(page)).toBeVisible();
  expect(await sawOnBack()).toBe(false);
});

test("the orders page lives in the URL: Next, Back, refresh", async ({
  page,
}) => {
  await page.goto(`/admin/${SHOP}/orders`);
  const pagination = page.getByRole("navigation", { name: "Pagination" });
  await expect(pagination).toContainText("Showing 1–10 of");

  // Next: the orders paid before page 1's last one (a keyset cursor).
  await pagination.getByRole("link", { name: "Next" }).click();
  await expect(page).toHaveURL(/\?before=[^&]+_[0-9a-f-]{36}$/);
  await expect(pagination).toContainText("Showing 11–20 of");

  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/admin/${SHOP}/orders$`));
  await expect(pagination).toContainText("Showing 1–10 of");

  await page.goForward();
  await expect(pagination).toContainText("Showing 11–20 of");
  await page.reload();
  await expect(pagination).toContainText("Showing 11–20 of");

  // Previous from page 2 is page 1 itself, the live one.
  await pagination.getByRole("link", { name: "Previous" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/${SHOP}/orders$`));
  await expect(pagination).toContainText("Showing 1–10 of");
});
