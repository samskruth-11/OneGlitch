import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const supabaseUrl = "https://abcdefghijklmnop.supabase.co";
const prod = { supabaseUrl, isDev: false };

/** The policy as a map: directive → its sources. */
function parse(policy: string): Map<string, string[]> {
  return new Map(
    policy.split("; ").map((part) => {
      const [name = "", ...sources] = part.split(" ");
      return [name, sources];
    }),
  );
}

describe("contentSecurityPolicy", () => {
  const csp = parse(contentSecurityPolicy(prod));

  it("is one line with no empty directive", () => {
    const policy = contentSecurityPolicy(prod);
    expect(policy).not.toMatch(/\n/);
    for (const [name, sources] of csp) {
      expect(sources.length, name).toBeGreaterThan(0);
    }
  });

  it("loads scripts only from us and Razorpay's checkout host", () => {
    expect(csp.get("script-src")).toEqual([
      "'self'",
      "'unsafe-inline'",
      "https://checkout.razorpay.com",
    ]);
  });

  it("adds 'unsafe-eval' in development only", () => {
    const dev = parse(contentSecurityPolicy({ supabaseUrl, isDev: true }));
    expect(dev.get("script-src")).toContain("'unsafe-eval'");
    expect(contentSecurityPolicy(prod)).not.toContain("unsafe-eval");
  });

  it("lets the page talk to Supabase over https and the Realtime websocket", () => {
    expect(csp.get("connect-src")).toEqual(
      expect.arrayContaining([
        "'self'",
        "https://abcdefghijklmnop.supabase.co",
        "wss://abcdefghijklmnop.supabase.co",
      ]),
    );
  });

  it("uses the Supabase origin even if the URL has a path or a slash", () => {
    const policy = contentSecurityPolicy({
      supabaseUrl: "https://abcdefghijklmnop.supabase.co/",
      isDev: false,
    });
    expect(parse(policy).get("connect-src")).toContain(
      "wss://abcdefghijklmnop.supabase.co",
    );
  });

  it("allows Razorpay's window and its calls", () => {
    expect(csp.get("frame-src")).toEqual([
      "https://api.razorpay.com",
      "https://checkout.razorpay.com",
    ]);
    expect(csp.get("connect-src")).toEqual(
      expect.arrayContaining([
        "https://api.razorpay.com",
        "https://lumberjack.razorpay.com",
      ]),
    );
  });

  it.each([
    ["default-src", ["'self'"]],
    [
      "img-src",
      [
        "'self'",
        "data:",
        "blob:",
        // AVIF photos straight from the bucket; only its folder.
        `${supabaseUrl}/storage/v1/object/public/product-images/`,
      ],
    ],
    ["font-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ])("sets %s to %j", (name, sources) => {
    expect(csp.get(name)).toEqual(sources);
  });
});

describe("securityHeaders", () => {
  const headers = new Map(
    securityHeaders(prod).map(({ key, value }) => [key, value]),
  );

  it("includes every header the rules ask for", () => {
    expect([...headers.keys()].sort()).toEqual([
      "Content-Security-Policy",
      "Permissions-Policy",
      "Referrer-Policy",
      "Strict-Transport-Security",
      "X-Content-Type-Options",
      "X-Frame-Options",
    ]);
  });

  it.each([
    ["Strict-Transport-Security", "max-age=63072000; includeSubDomains"],
    ["X-Content-Type-Options", "nosniff"],
    ["Referrer-Policy", "strict-origin-when-cross-origin"],
    ["X-Frame-Options", "DENY"],
  ])("sets %s to %s", (key, value) => {
    expect(headers.get(key)).toBe(value);
  });

  it("turns off unused browser features and keeps payment for Razorpay", () => {
    const policy = headers.get("Permissions-Policy") ?? "";
    for (const off of ["camera=()", "microphone=()", "geolocation=()"]) {
      expect(policy).toContain(off);
    }
    expect(policy).toContain('payment=(self "https://api.razorpay.com")');
  });

  it("uses the same policy as contentSecurityPolicy", () => {
    expect(headers.get("Content-Security-Policy")).toBe(
      contentSecurityPolicy(prod),
    );
  });
});
