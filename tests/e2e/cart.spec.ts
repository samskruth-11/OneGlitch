// The cart, from the first tap to a filled checkout form, at each width.
//
// Never places an order. Every POST the page tries to send is blocked and
// recorded: placing an order is a POST (a Next.js server action), so a
// regression that submits the form here fails the test instead of writing
// to the live database (and CI has no secret key anyway). Paying is covered
// by unit tests with fakes, and by hand with Razorpay's test mode.
import { expect, test } from "@playwright/test";
import { PRODUCT, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

test("add, reload, change the quantity in the cart, and reach a filled checkout form", async ({
  page,
  baseURL,
}) => {
  // Seen once (12 Dec 2026, a Pay press added on purpose): the order's POST
  // to /checkout was blocked here, and the test failed on this list.
  // Razorpay's script also POSTs its own logs; those are blocked but not
  // counted, so third-party logging can't make the test flaky.
  const posts: string[] = [];
  await page.route("**/*", (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    if (new URL(request.url()).origin === new URL(baseURL!).origin) {
      posts.push(request.url());
    }
    return route.abort();
  });

  await page.goto(SHOP.path);
  const header = page.getByRole("banner");

  // 1. Add from the grid: the + becomes the stepper, focus moves onto its
  //    "one more" button, and the header's cart says 1 item.
  const add = page.getByRole("button", {
    name: `Add ${PRODUCT.name} to cart`,
  });
  await expectHydrated(add);
  await add.click();
  const cardStepper = page.getByRole("group", {
    name: `Quantity of ${PRODUCT.name}`,
  });
  await expect(cardStepper).toBeVisible();
  await expect(
    cardStepper.getByRole("button", { name: `One more ${PRODUCT.name}` }),
  ).toBeFocused();
  await expect(
    header.getByRole("button", { name: "Cart, 1 item" }),
  ).toBeVisible();

  // 2. The cart lives in the browser (localStorage): a reload keeps it.
  await page.reload();
  await expect(
    header.getByRole("button", { name: "Cart, 1 item" }),
  ).toBeVisible();
  await expect(cardStepper.getByRole("status")).toHaveText("1");

  // 3. Open the cart sheet and make it two.
  await header.getByRole("button", { name: "Cart, 1 item" }).click();
  const cart = page.getByRole("dialog", { name: "Your cart" });
  await expect(cart).toBeVisible();
  const line = cart.getByRole("group", { name: `Quantity of ${PRODUCT.name}` });
  await line.getByRole("button", { name: `One more ${PRODUCT.name}` }).click();
  await expect(line.getByRole("status")).toHaveText("2");
  await expect(cart).toContainText("₹80");

  // 4. To checkout: the sheet closes, the summary and the form show.
  await cart.getByRole("link", { name: "Go to checkout" }).click();
  await expect(page).toHaveURL(`${SHOP.path}/checkout`);
  await expect(cart).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checkout");
  await expect(page.getByRole("main")).toContainText(PRODUCT.name);
  const pay = page.getByRole("button", { name: "Pay ₹80" });
  await expect(pay).toBeVisible();

  // 5. An empty form is refused in the browser: messages, focus on the
  //    first wrong field, and nothing sent.
  await pay.click();
  await expect(page.getByText("Enter your name.")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Your name" })).toBeFocused();

  // 6. Filled with fictional details, the form is ready. We stop here.
  await page.getByRole("textbox", { name: "Your name" }).fill("Asha Test");
  await page
    .getByRole("textbox", { name: "Mobile number" })
    .fill("98765 43210");
  await page.getByRole("textbox", { name: "Email" }).fill("asha@example.com");
  // The address is four fields in one named group; the landmark may stay
  // empty, and a PIN code typed with a space is fine.
  const address = page.getByRole("group", { name: "Delivery address" });
  await expect(address.getByRole("textbox")).toHaveCount(4);
  await expect(page.getByText("Enter your PIN code.")).toBeVisible();
  await address
    .getByRole("textbox", { name: "Flat / house no. and building" })
    .fill("12, Sai Residency");
  await address
    .getByRole("textbox", { name: "Street and area" })
    .fill("Station Road, near the clock tower");
  await address.getByRole("textbox", { name: "PIN code" }).fill("580 021");
  await expect(page.getByText("Enter your name.")).toBeHidden();
  await expect(page.getByText("Enter your PIN code.")).toBeHidden();
  await expect(pay).toBeEnabled();

  expect(posts).toEqual([]);
});
