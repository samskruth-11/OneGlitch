// @vitest-environment node
// The service worker's caching rules (public/sw.js), tested on the very file
// the browser downloads: it's plain JavaScript with no build step, so the
// test runs it in a fresh V8 context (node:vm) with a stand-in `self` and
// reads the functions it declares. What's tested is what ships.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  categoryPath,
  checkoutPath,
  orderPath,
  productPath,
  shopPath,
} from "@/features/catalog/paths";
import { SIGN_IN_PATH, adminOrdersPath } from "@/features/admin/admin-path";
import { serviceWorkerUrl } from "./service-worker-url";

type Kind = "bypass" | "static" | "image" | "page" | "private-page";
type RequestLike = {
  method: string;
  url: string;
  mode: string;
  headers: { get(name: string): string | null };
};
type Rules = {
  workerSettings(href: string): {
    version: string;
    locales: string[];
    defaultLocale: string;
  };
  cacheNames(version: string): Record<string, string>;
  requestKind(request: RequestLike, origin: string, locales: string[]): Kind;
  offlinePath(pathname: string, locales: string[], def: string): string;
  offlinePages(
    locales: string[],
    def: string,
  ): { path: string; locale: string }[];
  offlinePageRequestInit(locale: string): RequestInit;
  withoutRedirect(response: Response): Promise<Response>;
  staticAssetUrls(html: string): string[];
  isCacheableResponse(response: Response): boolean;
  keysToEvict<T>(keys: T[], max: number): T[];
  cacheLimit(cacheKey: string): number | null;
  cachesToDelete(all: string[], current: Record<string, string>): string[];
};

function loadWorker(): Rules {
  const source = readFileSync(join(process.cwd(), "public/sw.js"), "utf8");
  // The worker's listeners register on `self`; here they go nowhere.
  const self = {
    addEventListener: () => {},
    location: { href: `${ORIGIN}/sw.js?v=t`, origin: ORIGIN },
  };
  const context: Record<string, unknown> = { self, URL, Response };
  runInNewContext(source, context);
  return context as unknown as Rules;
}

const ORIGIN = "https://shop.example";
const LOCALES = ["en", "kn"];
const rules = loadWorker();

/** A request as the browser hands it to the worker. */
function request(
  path: string,
  { method = "GET", mode = "cors", rsc = false, origin = ORIGIN } = {},
): RequestLike {
  return {
    method,
    url: `${origin}${path}`,
    mode,
    headers: { get: (name) => (rsc && name === "rsc" ? "1" : null) },
  };
}
const kind = (path: string, options?: Parameters<typeof request>[1]) =>
  rules.requestKind(request(path, options), ORIGIN, LOCALES);
const pageLoad = (path: string) => kind(path, { mode: "navigate" });

describe("requestKind: page loads", () => {
  it.each([
    "/",
    "/kn",
    shopPath("kesari-oven"),
    `/kn${shopPath("kesari-oven")}`,
    categoryPath("kesari-oven", "breads"),
    productPath("kesari-oven", "pav-6"),
  ])("keeps a copy of the public page %s", (path) => {
    expect(pageLoad(path)).toBe("page");
  });

  it.each([
    ["checkout", checkoutPath("kesari-oven")],
    ["an order page (private token)", orderPath("kesari-oven", "tok3n")],
    ["an order page in Kannada", `/kn${orderPath("kesari-oven", "tok3n")}`],
    // The old search page's address (it redirects to the shop's own page).
    ["search (what someone typed)", `${shopPath("kesari-oven")}/search?q=pav`],
    ["a shop page with a query", `${shopPath("kesari-oven")}?utm=x`],
    ["the admin", "/admin"],
    ["the orders board", adminOrdersPath("kesari-oven")],
    ["sign-in", SIGN_IN_PATH],
    ["the admin, spelt with an escape", "/%61dmin"],
    ["an API route opened in a tab", "/api/orders/tok3n"],
    ["a path we don't know", "/store/kesari-oven/p/pav-6/extra"],
    ["a slug with capitals", "/store/Kesari-Oven"],
    ["the offline page itself", "/offline"],
  ])("never keeps %s", (_, path) => {
    expect(pageLoad(path)).toBe("private-page");
  });
});

describe("requestKind: other requests", () => {
  it("caches Next.js's hashed build files first", () => {
    expect(kind("/_next/static/chunks/0a1b2c.js")).toBe("static");
    expect(kind("/_next/static/media/geist.woff2")).toBe("static");
  });

  it("takes photos from the network first", () => {
    expect(kind("/_next/image?url=%2Fx.avif&w=640&q=75")).toBe("image");
  });

  it.each([
    [
      "a POST (Server Actions, forms)",
      "/store/kesari-oven",
      { method: "POST" },
    ],
    ["Next.js's router data", "/store/kesari-oven", { rsc: true }],
    ["an API call", "/api/orders/tok3n", {}],
    ["the manifest", "/manifest.webmanifest", {}],
    ["Supabase", "/rest/v1/orders", { origin: "https://x.supabase.co" }],
    [
      "Razorpay",
      "/v1/checkout.js",
      { origin: "https://checkout.razorpay.com" },
    ],
  ])("stays out of %s", (_, path, options) => {
    expect(kind(path, options)).toBe("bypass");
  });
});

describe("workerSettings and cacheNames", () => {
  it("reads the build and languages from the worker's URL", () => {
    expect(
      rules.workerSettings(`${ORIGIN}/sw.js?v=abc123&locales=en,kn&default=en`),
    ).toEqual({
      version: "abc123",
      locales: ["en", "kn"],
      defaultLocale: "en",
    });
  });

  it("reads back exactly what the page puts in the URL", () => {
    const url = serviceWorkerUrl({
      version: "dpl_9",
      locales: ["en", "kn", "hi"],
      defaultLocale: "en",
    });
    expect(rules.workerSettings(`${ORIGIN}${url}`)).toEqual({
      version: "dpl_9",
      locales: ["en", "kn", "hi"],
      defaultLocale: "en",
    });
  });

  it("falls back to something safe when the URL has nothing", () => {
    expect(rules.workerSettings(`${ORIGIN}/sw.js`)).toEqual({
      version: "0",
      locales: ["en"],
      defaultLocale: "en",
    });
  });

  it("names every cache after the build, so a new build starts clean", () => {
    const names = Object.values(rules.cacheNames("b2"));
    expect(names).toHaveLength(4);
    for (const name of names) expect(name).toMatch(/^thela-[a-z]+-b2$/);
  });
});

describe("offline pages", () => {
  it("answers in the language of the page that failed", () => {
    expect(rules.offlinePath("/kn/store/kesari-oven", LOCALES, "en")).toBe(
      "/kn/offline",
    );
    expect(rules.offlinePath("/store/kesari-oven", LOCALES, "en")).toBe(
      "/offline",
    );
    expect(rules.offlinePath("/en/store/x", LOCALES, "en")).toBe("/offline");
  });

  it("saves one per language", () => {
    expect(rules.offlinePages(LOCALES, "en")).toEqual([
      { path: "/offline", locale: "en" },
      { path: "/kn/offline", locale: "kn" },
    ]);
  });

  it("asks for each in its own language, without cookies, past the cache", () => {
    expect(rules.offlinePageRequestInit("kn")).toEqual({
      cache: "reload",
      credentials: "omit",
      headers: { "Accept-Language": "kn" },
    });
  });

  it("saves a redirected answer as a fresh one, body and headers kept", async () => {
    const original = new Response("<h1>offline</h1>", {
      status: 200,
      headers: { "content-type": "text/html" },
    });
    Object.defineProperty(original, "redirected", { value: true });

    const copy = await rules.withoutRedirect(original);

    expect(copy.redirected).toBe(false);
    expect(copy.status).toBe(200);
    expect(copy.headers.get("content-type")).toBe("text/html");
    expect(await copy.text()).toBe("<h1>offline</h1>");
  });

  it("leaves an answer that wasn't redirected as it is", async () => {
    const original = new Response("x");
    expect(await rules.withoutRedirect(original)).toBe(original);
  });

  it("finds the build files an offline page needs, once each", () => {
    const html = `<link rel="stylesheet" href="/_next/static/chunks/a.css"/>
      <script src="/_next/static/chunks/b.js?dpl=x&amp;y=1" async></script>
      <script src="/_next/static/chunks/b.js?dpl=x&amp;y=1" async></script>
      <link rel="preload" href="/_next/static/media/f.woff2" as="font"/>
      <img src="/_next/image?url=x"/><a href="/store/x">x</a>`;
    expect(rules.staticAssetUrls(html)).toEqual([
      "/_next/static/chunks/a.css",
      "/_next/static/chunks/b.js?dpl=x&y=1",
      "/_next/static/media/f.woff2",
    ]);
  });
});

describe("isCacheableResponse", () => {
  // The fields the rule reads. A plain object: a real Response's `type`
  // and `redirected` are read-only, set by the browser.
  const response = (
    init: { status?: number; cacheControl?: string },
    extra: { type?: string; redirected?: boolean } = {},
  ) => {
    const status = init.status ?? 200;
    const headers = new Headers(
      init.cacheControl ? { "cache-control": init.cacheControl } : {},
    );
    const like = { ok: status < 300, status, headers, type: "basic" };
    return { ...like, redirected: false, ...extra } as unknown as Response;
  };

  it("saves a complete answer", () => {
    expect(rules.isCacheableResponse(response({}))).toBe(true);
    expect(
      rules.isCacheableResponse(
        response({ cacheControl: "s-maxage=31536000" }),
      ),
    ).toBe(true);
  });

  it("never saves an error, a redirect, another site's answer or no-store", () => {
    expect(rules.isCacheableResponse(response({ status: 500 }))).toBe(false);
    expect(rules.isCacheableResponse(response({}, { redirected: true }))).toBe(
      false,
    );
    expect(rules.isCacheableResponse(response({}, { type: "opaque" }))).toBe(
      false,
    );
    expect(
      rules.isCacheableResponse(
        response({ cacheControl: "private, no-cache, no-store, max-age=0" }),
      ),
    ).toBe(false);
  });
});

describe("cacheLimit", () => {
  it("never evicts a build's static files, so saved pages keep their scripts", () => {
    expect(rules.cacheLimit("static")).toBeNull();
  });

  it("keeps the newest saved pages and photos", () => {
    expect(rules.cacheLimit("pages")).toBe(30);
    expect(rules.cacheLimit("images")).toBe(60);
  });
});

describe("keysToEvict", () => {
  it("drops the oldest so that the limit stays", () => {
    expect(rules.keysToEvict(["a", "b", "c", "d"], 2)).toEqual(["a", "b"]);
    expect(rules.keysToEvict(["a"], 2)).toEqual([]);
  });
});

describe("cachesToDelete", () => {
  it("deletes our caches of other builds, and nothing else", () => {
    const current = rules.cacheNames("new");
    const all = [
      ...Object.values(current),
      "thela-static-old",
      "thela-pages-old",
      "someone-elses-cache",
    ];
    expect(rules.cachesToDelete(all, current)).toEqual([
      "thela-static-old",
      "thela-pages-old",
    ]);
  });
});
