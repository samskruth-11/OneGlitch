// The security headers on every response (next.config.ts `headers()`), built
// by pure functions so the exact values are unit-tested.
//
// Why a fixed policy and not a per-request nonce (DECISIONS 2026-12-12,
// "Security headers"): shop and product pages are prerendered and served
// from the CDN. A nonce must be new on every request, which would make every
// page render on every request. So the policy is the same for every
// response, and scripts allow 'unsafe-inline': each page carries inline
// scripts that change with its content (React's streamed data,
// `self.__next_f.push(...)`, next-themes' theme script, Turbopack's
// bootstrap), so they can't be listed by hash in a fixed header. What still
// protects us: scripts load only from our origin and Razorpay's checkout
// host, the page can talk only to us, Supabase and Razorpay (so injected
// code has nowhere to send data), no plugins, no <base> tag tricks, forms
// post only to us, and nobody can frame the site.
//
// Hosts for Razorpay: its docs list none for CSP (read 12 Dec 2026), so they
// come from loading the checkout and opening Razorpay's window in Chromium
// on a production build and recording which requests the page itself made:
// the script from checkout.razorpay.com, a beacon to lumberjack.razorpay.com
// and the window, an iframe from api.razorpay.com. Everything else Razorpay
// loads comes from inside that iframe, which follows Razorpay's own policy.
// If Razorpay moves a host, payments break with a CSP error in the console:
// the live test payment after each change to this file is the check.
import { productImagesBaseUrl } from "../features/catalog/product-image";
import { CHECKOUT_SCRIPT_URL } from "../features/payments/razorpay-checkout";

export type SecurityHeaderOptions = {
  /** The Supabase project URL, https://<ref>.supabase.co. */
  supabaseUrl: string;
  /** `next dev`: React needs eval for its debugging stacks. */
  isDev: boolean;
};

const RAZORPAY_CHECKOUT = new URL(CHECKOUT_SCRIPT_URL).origin;
const RAZORPAY_API = "https://api.razorpay.com";
const RAZORPAY_LOGS = "https://lumberjack.razorpay.com";

/** The Content-Security-Policy value: one line, directives joined by "; ". */
export function contentSecurityPolicy({
  supabaseUrl,
  isDev,
}: SecurityHeaderOptions): string {
  const supabase = new URL(supabaseUrl).origin;
  // Realtime (the live order page) talks to the same host over a websocket.
  const supabaseRealtime = supabase.replace(/^https:/, "wss:");

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(isDev ? ["'unsafe-eval'"] : []),
      RAZORPAY_CHECKOUT,
    ],
    // Inline style attributes (Radix positions menus with them) and the
    // <style> tags Razorpay's script adds.
    "style-src": ["'self'", "'unsafe-inline'"],
    // Photos come through next/image (/_next/image, our origin), except
    // AVIF ones, which come straight from the product-images bucket
    // (photoServedAsIs). Only that folder, not all of Supabase.
    "img-src": ["'self'", "data:", "blob:", productImagesBaseUrl(supabaseUrl)],
    // next/font serves the fonts from our origin.
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      supabase,
      supabaseRealtime,
      RAZORPAY_API,
      RAZORPAY_LOGS,
    ],
    "frame-src": [RAZORPAY_API, RAZORPAY_CHECKOUT],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    // Nobody may put our pages in a frame (clickjacking).
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => `${name} ${sources.join(" ")}`)
    .join("; ");
}

/** Every security header, in the shape next.config.ts `headers()` takes. */
export function securityHeaders(
  options: SecurityHeaderOptions,
): { key: string; value: string }[] {
  return [
    {
      key: "Content-Security-Policy",
      value: contentSecurityPolicy(options),
    },
    // Browsers use HTTPS only for two years after a visit. Browsers ignore
    // it over plain http, so `next start` on http://localhost is unaffected.
    // No `preload`: the address is a vercel.app subdomain, which we can't
    // submit to the preload list.
    {
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    },
    // A file is run or shown only as the type the server says it is.
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Other sites see only our origin, never the path: an order page's
    // link carries its private token.
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Features nobody here uses are off, for us and for any frame.
    // Payment stays open to Razorpay's window (its wallets may use it).
    {
      key: "Permissions-Policy",
      value: `camera=(), microphone=(), geolocation=(), browsing-topics=(), payment=(self "${RAZORPAY_API}")`,
    },
    // frame-ancestors' older twin, for browsers without CSP level 2.
    { key: "X-Frame-Options", value: "DENY" },
  ];
}
