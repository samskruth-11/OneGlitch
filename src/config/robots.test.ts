import { describe, expect, it } from "vitest";
import { robotsRules } from "./robots";

const site = "https://shop.example";

function disallowed(locales: string[] = ["en"]): string[] {
  const { rules } = robotsRules({
    siteUrl: site,
    locales,
    defaultLocale: "en",
  });
  if (Array.isArray(rules)) throw new Error("expected one rule group");
  return [rules.disallow ?? []].flat();
}

/**
 * Whether a robots.txt pattern matches a path, the way Google reads it:
 * a prefix match where `*` is any run of characters and a final `$` is the
 * end of the URL.
 */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const source = body
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}${anchored ? "$" : ""}`).test(path);
}

const blocked = (path: string, locales?: string[]) =>
  disallowed(locales).some((pattern) => matches(pattern, path));

describe("robotsRules", () => {
  it("lets every crawler in and points to the sitemap", () => {
    const robots = robotsRules({
      siteUrl: site,
      locales: ["en"],
      defaultLocale: "en",
    });
    expect(robots.rules).toMatchObject({ userAgent: "*", allow: "/" });
    expect(robots.sitemap).toBe("https://shop.example/sitemap.xml");
  });

  it.each([
    "/api/orders/0123456789abcdef0123456789abcdef",
    "/api/webhooks/catalogue",
    "/admin",
    "/admin/kesari-oven/orders",
    "/store/kesari-oven/checkout",
    "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
  ])("keeps crawlers out of %s", (path) => {
    expect(blocked(path)).toBe(true);
  });

  it.each([
    "/",
    "/store/kesari-oven",
    "/store/kesari-oven/c/breads",
    "/store/kesari-oven/p/ladi-pav-6",
    "/store/kesari-oven/search?q=bread",
    // Product slugs that merely start like a blocked page.
    "/store/kesari-oven/p/checkout-bag",
    "/store/kesari-oven/p/order-cake",
    "/sitemap.xml",
  ])("lets crawlers into %s", (path) => {
    expect(blocked(path)).toBe(false);
  });

  it("repeats the page rules for every language with a prefix", () => {
    const locales = ["en", "kn", "hi"];
    for (const path of [
      "/kn/admin",
      "/hi/store/kesari-oven/checkout",
      "/kn/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
    ]) {
      expect(blocked(path, locales), path).toBe(true);
    }
    expect(blocked("/kn/store/kesari-oven", locales)).toBe(false);
    // English has no prefix, so no /en/ rules.
    expect(disallowed(locales).some((p) => p.startsWith("/en/"))).toBe(false);
  });
});
