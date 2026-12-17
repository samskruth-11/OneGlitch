// The admin's frame, signed out (the sign-in page sits in the same layout,
// so this runs in CI, which has no owner's sign-in).
//
// Until 15 Dec 2026 admin pages had no "Skip to content" link, so a
// keyboard user passed the bar's links and buttons on every page.
import { expect, test } from "@playwright/test";

test("the first Tab on an admin page reaches a working skip link", async ({
  page,
}) => {
  await page.goto("/admin/login");
  await expect(
    page.getByRole("heading", { name: "Sign in to your shop" }),
  ).toBeVisible();

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("main#main")).toBeVisible();
});
