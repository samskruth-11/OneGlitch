import { describe, expect, it } from "vitest";
import { buildVersion, serviceWorkerUrl } from "./service-worker-url";

describe("serviceWorkerUrl", () => {
  it("names the build and the languages in the worker's URL", () => {
    expect(
      serviceWorkerUrl({
        version: "dpl_123",
        locales: ["en", "kn", "hi"],
        defaultLocale: "en",
      }),
    ).toBe("/sw.js?v=dpl_123&locales=en%2Ckn%2Chi&default=en");
  });

  it("escapes a value that isn't URL-safe", () => {
    expect(
      serviceWorkerUrl({
        version: "a&b",
        locales: ["en"],
        defaultLocale: "en",
      }),
    ).toBe("/sw.js?v=a%26b&locales=en&default=en");
  });
});

describe("buildVersion", () => {
  it("prefers Vercel's deployment id, new on every deploy", () => {
    expect(
      buildVersion({
        VERCEL_DEPLOYMENT_ID: "dpl_abc",
        VERCEL_GIT_COMMIT_SHA: "0a1b2c",
      }),
    ).toBe("dpl_abc");
  });

  it("off Vercel, takes Next.js's deployment id first", () => {
    expect(
      buildVersion({ NEXT_DEPLOYMENT_ID: "rel-42", GITHUB_SHA: "9f8e7d" }),
    ).toBe("rel-42");
  });

  it("falls back to the commit, then to one local name", () => {
    expect(buildVersion({ VERCEL_GIT_COMMIT_SHA: "0a1b2c" })).toBe("0a1b2c");
    expect(buildVersion({ GITHUB_SHA: "9f8e7d" })).toBe("9f8e7d");
    expect(buildVersion({})).toBe("local");
    expect(buildVersion({ VERCEL_DEPLOYMENT_ID: "" })).toBe("local");
  });
});
