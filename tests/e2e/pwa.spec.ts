// The PWA on a production build (`next start`), in real Chromium: the
// service worker (public/sw.js) installs, keeps public shop pages for
// offline, never keeps private ones, and shows the offline page when the
// network is gone. The rules themselves are unit-tested
// (src/features/pwa/sw-rules.test.ts); this checks the browser does what
// they say.
//
// Phone only: a worker is per origin, not per screen size, and the phone is
// where a dropped connection happens. Each test gets a fresh browser
// context, so a fresh worker and empty caches.
//
// `context.setOffline(true)` cuts the network for the page and its worker
// alike, the way a phone losing signal does.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { CATEGORY, SHOP } from "./catalogue";
import { expectHydrated } from "./hydration";

// Full Chromium in its new headless mode, not the lighter headless shell
// the other specs use: the shell answers "no installability errors" even
// for a page with no manifest at all (seen 13 Dec 2026), so the install
// check below would prove nothing there. Playwright allows `channel` only
// for a whole file.
test.use({ channel: "chromium" });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== "phone", "one width is enough");
});

const OFFLINE_HEADING = { level: 1, name: "You’re offline" } as const;

/** Opens a page and waits until the worker controls it. */
async function openWithWorker(page: Page, path = "/") {
  await page.goto(path);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

/**
 * The build the running worker was registered for (`v` in its URL): the
 * deployment id or commit, "local" on a laptop (buildVersion).
 */
function workerVersion(page: Page) {
  return page.evaluate(
    () =>
      new URL(
        navigator.serviceWorker.controller?.scriptURL ?? location.href,
      ).searchParams.get("v") ?? "",
  );
}

/** Every URL saved in any of the worker's caches. */
function savedUrls(page: Page) {
  return page.evaluate(async () => {
    const urls: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) urls.push(request.url);
    }
    return urls;
  });
}

test("the worker installs and saves each offline page with its files", async ({
  page,
}) => {
  await openWithWorker(page);

  const names = await page.evaluate(() => caches.keys());
  expect(names).toContain(`thela-shell-${await workerVersion(page)}`);
  const saved = await savedUrls(page);
  expect(saved.some((url) => new URL(url).pathname === "/offline")).toBe(true);
  // Its styles, at least: the offline page must look right with no network.
  expect(saved.some((url) => /\/_next\/static\/.+\.css/.test(url))).toBe(true);
});

test("offline, a page not opened before shows the offline page; Try again loads it once back", async ({
  page,
  context,
}) => {
  await openWithWorker(page);
  await context.setOffline(true);

  await page.goto(CATEGORY.path);
  await expect(page.getByRole("heading", OFFLINE_HEADING)).toBeVisible();
  // The address bar keeps the page the shopper wanted.
  expect(new URL(page.url()).pathname).toBe(CATEGORY.path);

  await context.setOffline(false);
  const retry = page.getByRole("button", { name: "Try again" });
  await expectHydrated(retry);
  await retry.click();
  await expect(
    page.getByRole("heading", { level: 1, name: CATEGORY.name }),
  ).toBeVisible();
});

test("offline, a shop page opened before opens from the saved copy", async ({
  page,
  context,
}) => {
  await openWithWorker(page);
  await page.goto(SHOP.path); // through the worker now, so it's saved
  const shopName = page.getByRole("heading", { level: 1, name: SHOP.name });
  await expect(shopName).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(shopName).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Breadcrumb" }),
  ).toContainText("All shops");
});

/**
 * Stands in for next-intl's language detection, which Step 37's second
 * language turns on: a request for /offline from a browser that prefers
 * Kannada (Accept-Language or the NEXT_LOCALE cookie) is redirected to the
 * Kannada page. /kn/offline doesn't exist yet, so the redirect goes to
 * /offline?detected=kn, which the server answers with the offline page:
 * the worker sees exactly what it would see then, a redirected 200.
 * `always`: redirect whatever the request says (a host or proxy that
 * rewrites URLs), to prove the worker copes with any redirect.
 */
async function redirectOfflinePage(context: BrowserContext, always = false) {
  await context.route(
    (url) => url.pathname === "/offline" && !url.searchParams.has("detected"),
    async (route) => {
      const headers = route.request().headers();
      const prefersKannada =
        (headers["accept-language"] ?? "").startsWith("kn") ||
        (headers["cookie"] ?? "").includes("NEXT_LOCALE=kn");
      if (!always && !prefersKannada) return route.continue();
      await route.fulfill({
        status: 307,
        headers: { location: "/offline?detected=kn" },
      });
    },
  );
}

test.describe("a shopper whose browser prefers another language", () => {
  test.use({ locale: "kn-IN" }); // Accept-Language: kn-IN

  test.beforeEach(async ({ context, baseURL }) => {
    await context.addCookies([
      { name: "NEXT_LOCALE", value: "kn", url: baseURL ?? "" },
    ]);
  });

  test("still gets the offline page when the language would redirect", async ({
    page,
    context,
  }) => {
    await redirectOfflinePage(context);
    await openWithWorker(page);
    await context.setOffline(true);

    await page.goto(CATEGORY.path);
    await expect(page.getByRole("heading", OFFLINE_HEADING)).toBeVisible();
  });

  test("still gets the offline page when the server redirects anyway", async ({
    page,
    context,
  }) => {
    await redirectOfflinePage(context, true);
    await openWithWorker(page);
    await context.setOffline(true);

    await page.goto(CATEGORY.path);
    await expect(page.getByRole("heading", OFFLINE_HEADING)).toBeVisible();
  });
});

test("checkout, an order page and the admin are never saved, and offline show the offline page", async ({
  page,
  context,
}) => {
  const order = `${SHOP.path}/order/not-a-real-token`;
  await openWithWorker(page);
  for (const path of [`${SHOP.path}/checkout`, order, "/admin"]) {
    await page.goto(path);
  }

  const saved = (await savedUrls(page)).map((url) => new URL(url).pathname);
  expect(saved.filter((path) => /checkout|\/order\/|admin/.test(path))).toEqual(
    [],
  );

  await context.setOffline(true);
  await page.goto(order);
  await expect(page.getByRole("heading", OFFLINE_HEADING)).toBeVisible();
});

test("a new build's worker replaces the old one and deletes its caches", async ({
  page,
}) => {
  await openWithWorker(page);
  const old = await workerVersion(page);
  expect(await page.evaluate(() => caches.keys())).toContain(
    `thela-shell-${old}`,
  );

  // Let the old worker finish its fetches first (photos, prefetches): a
  // browser holds the new worker until they are done.
  await page.waitForLoadState("networkidle");
  // What a deploy does: the page registers the worker at a new `v`.
  await page.evaluate(() =>
    navigator.serviceWorker.register("/sw.js?v=next&locales=en&default=en", {
      scope: "/",
      updateViaCache: "none",
    }),
  );

  // The old caches go in the new worker's activate step: wait until that
  // has finished (state "activated"), not just until the page switches to
  // it (that happens as activation starts). A browser also holds a new
  // worker, `skipWaiting()` or not, until the old one's requests in flight
  // are done (seen 13 Dec 2026: 6 s and more at phone width, while photos
  // were still being converted), hence the long wait.
  await expect
    .poll(
      () =>
        page.evaluate(async () => {
          // Every worker of the registration, so a failure says where it
          // stuck: "installing next, active local" or "active next".
          const registration = await navigator.serviceWorker.getRegistration();
          const workers = {
            installing: registration?.installing,
            waiting: registration?.waiting,
            active: registration?.active,
          };
          return Object.entries(workers)
            .filter(([, worker]) => worker)
            .map(([slot, worker]) => {
              const version = new URL(worker!.scriptURL).searchParams.get("v");
              return `${slot} ${version}:${worker!.state}`;
            })
            .join(", ");
        }),
      { timeout: 30_000 },
    )
    .toBe("active next:activated");
  const names = await page.evaluate(() => caches.keys());
  expect(names).toContain("thela-shell-next");
  expect(names.filter((name) => name.endsWith(`-${old}`))).toEqual([]);
});

test("the worker's file is served fresh, as JavaScript, with its own policy", async ({
  request,
}) => {
  const response = await request.get("/sw.js");
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers["cache-control"]).toBe("no-cache");
  expect(headers["content-type"]).toBe("application/javascript; charset=utf-8");
  expect(headers["content-security-policy"]).toBe(
    "default-src 'self'; script-src 'self'",
  );
});

test("the manifest is valid and Chrome sees nothing stopping an install", async ({
  page,
}) => {
  await page.goto("/");
  // Chrome's own checks, through the DevTools protocol: the manifest's
  // parse errors, then anything that would stop "Install".
  const cdp = await page.context().newCDPSession(page);
  const manifest = await cdp.send("Page.getAppManifest");
  expect(new URL(manifest.url).pathname).toBe("/manifest.webmanifest");
  expect(manifest.errors).toEqual([]);
  const { installabilityErrors } = await cdp.send(
    "Page.getInstallabilityErrors",
  );
  // Playwright's browser contexts are private windows, where Chrome never
  // offers to install; every other reason must be absent.
  expect(
    installabilityErrors
      .map((error) => error.errorId)
      .filter((id) => id !== "in-incognito"),
  ).toEqual([]);
});

test("the PWA's files are served as files, not routed as pages", async ({
  request,
}) => {
  // src/proxy.ts's matcher skips paths with a dot; a redirect to /en/...
  // or a 404 page here would break install and the worker.
  const files = {
    "/manifest.webmanifest": "application/manifest+json",
    "/icons/icon-192.png": "image/png",
    "/icons/icon-512.png": "image/png",
    "/icons/maskable-512.png": "image/png",
    "/apple-icon.png": "image/png",
    "/sw.js": "application/javascript; charset=utf-8",
  };
  for (const [path, type] of Object.entries(files)) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()["content-type"], path).toBe(type);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`the offline page has no axe violations (${theme})`, async ({
    page,
    context,
  }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await openWithWorker(page);
    await context.setOffline(true);
    await page.goto(SHOP.path + "/c/not-saved");
    await expect(page.getByRole("heading", OFFLINE_HEADING)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);

    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(violations.map((v) => v.id)).toEqual([]);
  });
}
