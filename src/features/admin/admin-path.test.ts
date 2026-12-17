import { describe, expect, it } from "vitest";
import { adminPathFromUrl, afterSignInPath } from "./admin-path";

const LOCALES = ["en", "kn", "hi"] as const;

describe("adminPathFromUrl", () => {
  it.each([
    ["/admin", { page: "protected", prefix: "" }],
    ["/admin/", { page: "protected", prefix: "" }],
    ["/admin/kesari-oven/orders", { page: "protected", prefix: "" }],
    ["/kn/admin/kesari-oven/orders", { page: "protected", prefix: "/kn" }],
    ["/admin/login", { page: "sign-in", prefix: "" }],
    ["/hi/admin/login", { page: "sign-in", prefix: "/hi" }],
    // "login" under a shop is a (missing) shop page, so still protected.
    ["/admin/login/extra", { page: "protected", prefix: "" }],
    // Encoded letters: next-intl decodes before routing, so must we, or the
    // session refresh is skipped for a URL that still reaches the admin.
    ["/%61dmin/kesari-oven/orders", { page: "protected", prefix: "" }],
    ["/admin/%6Cogin", { page: "sign-in", prefix: "" }],
  ])("%s is an admin page", (path, expected) => {
    expect(adminPathFromUrl(path, LOCALES)).toEqual(expected);
  });

  it.each(["/", "/store/kesari-oven", "/administrator", "/xx/admin", "/en"])(
    "%s is not",
    (path) => {
      expect(adminPathFromUrl(path, LOCALES)).toBeNull();
    },
  );
});

describe("afterSignInPath", () => {
  it.each([
    "/admin",
    "/admin/kesari-oven/orders",
    "/admin/kesari-oven/orders?status=packed",
  ])("keeps the admin page %s", (next) => {
    expect(afterSignInPath(next)).toBe(next);
  });

  it.each([
    null,
    undefined,
    "",
    "admin",
    "https://evil.example/admin",
    "//evil.example/admin",
    "/\\evil.example/admin",
    "/store/kesari-oven",
    "/admin/login",
    "/admin/login?next=/admin",
    // Fixed 15 Dec 2026: a browser reads "/admin/..//evil.example" as
    // "//evil.example", another site. ".." may also be written "%2e%2e".
    "/admin/..//evil.example",
    "/admin/%2e%2e//evil.example",
    "/admin/.%2E/%2F/evil.example",
    "/admin/../store/kesari-oven",
    "/admin/kesari-oven/../login",
    "/admin/./login",
    "/admin//evil.example",
    "/\t/evil.example/admin",
    // The sign-in page with a letter encoded: the proxy decodes it, so a
    // chain of these sent a signed-in owner round in redirects.
    "/admin/%6Cogin",
    "/admin/%6Cogin?next=/admin/%6Cogin",
    "/admin/logi%6E",
  ])("sends %s to the admin home", (next) => {
    expect(afterSignInPath(next)).toBe("/admin");
  });

  it("answers with the path as a browser will read it", () => {
    expect(afterSignInPath("/admin/x/../kesari-oven/orders?page=2#top")).toBe(
      "/admin/kesari-oven/orders?page=2#top",
    );
    expect(afterSignInPath("/admin/")).toBe("/admin/");
  });
});
