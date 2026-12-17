// The headers for the service worker's own file (public/sw.js), added in
// next.config.ts `headers()` after the security headers for every path, so
// these win where both set the same header (Next.js: the last match for a
// key overrides earlier ones). As in the installed Next.js PWA guide
// (node_modules/next/dist/docs/app/guides/progressive-web-apps.md).

/** The worker's URL path; registration and next.config.ts both use it. */
export const SERVICE_WORKER_PATH = "/sw.js";

export function serviceWorkerHeaders(): { key: string; value: string }[] {
  return [
    // Ask the server every time (a 304 when unchanged), so a fixed worker
    // reaches shoppers on their next visit. Browsers already skip their
    // HTTP cache when checking a worker for updates; this also stops a CDN
    // or proxy in between from serving an old copy.
    { key: "Cache-Control", value: "no-cache" },
    { key: "Content-Type", value: "application/javascript; charset=utf-8" },
    // A worker's policy comes from its own response, not the page's. It
    // loads no scripts and only ever talks to our origin, so: nothing else.
    {
      key: "Content-Security-Policy",
      value: "default-src 'self'; script-src 'self'",
    },
  ];
}
