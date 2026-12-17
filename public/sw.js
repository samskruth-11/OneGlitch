// The service worker: a script the browser keeps running beside our pages,
// which sees every request they make and decides how to answer it. It's
// what lets a shopper on a patchy connection still open the shop.
//
// Its life, in order (what triggers each step, what can go wrong):
//   1. Registered by ServiceWorkerRegistration (root layout, production
//      only) as /sw.js?v=<build>&locales=…: a new deploy changes `v`, so
//      the URL changes and the browser installs a new worker even though
//      this file's bytes didn't change. Served with `Cache-Control:
//      no-cache` and registered with `updateViaCache: "none"`, so neither
//      the browser nor a cache in between hands out a stale copy.
//   2. install: saves each language's offline page and the build files it
//      loads (styles, scripts, fonts) into this build's "shell" cache. If
//      any of it fails (offline, a 500), install fails and the browser
//      simply tries again on the next visit; the old worker stays.
//      skipWaiting(): the new worker doesn't wait for every tab to close.
//   3. activate: deletes every cache of other builds (so shoppers never
//      get an old build's files, and storage doesn't grow), turns on
//      navigation preload (the page request starts while the worker
//      boots), and claims open tabs.
//   4. fetch: every request goes through `requestKind` (the rules below).
//      Saving is best effort: a full disk or a failed write never breaks
//      the page. Limits (cacheLimit): saved pages and photos keep their
//      newest entries; the build's static files have no count limit, so
//      a saved page's scripts and styles are never evicted while its HTML
//      stays (offline it would show but not work: no cart). That cache
//      only ever holds this build's hashed files, a finite set, and the
//      next build's worker deletes it (step 3).
// What it never does: answer for another site, touch a POST, or save a
// page that isn't on the allow-list.
//
// The rules are pure functions (no `self`, no caches), so
// src/features/pwa/sw-rules.test.ts loads this very file and tests them.
//
// The rules, in one place. A request is one of:
//   - "bypass": the worker stays out of it and the browser does what it
//     would without a worker. Everything not listed below: other sites
//     (Supabase, Razorpay), anything that isn't a GET, Next.js's in-app
//     navigation data (the `rsc` header), API routes, the manifest, icons.
//   - "static": Next.js's build files (/_next/static/...). Their names carry
//     a hash of their content, so a file never changes under its name:
//     cache first, the network only the first time.
//   - "image": product photos through next/image (/_next/image: owners'
//     uploads). Network first, so a new photo shows; the cached copy only
//     when offline. The AVIF photos come straight from the Storage bucket,
//     another origin, so they're "bypass": the browser's own cache keeps
//     them (the bucket's one day), not this worker. Caching them here would
//     mean saving opaque answers (an <img> asks without CORS), whose status
//     the worker can't check and which Chrome counts as several MB each
//     against the site's storage (DECISIONS 2026-12-14).
//   - "page": a page load of a public shop page (an allow-list: the home
//     page, a shop, a category, a product; no query string). Network first;
//     offline, the copy saved last time, else the offline page.
//   - "private-page": every other page load: checkout, the order page (its
//     link carries a private token), the admin, sign-in, search. Network
//     only, never saved; offline, the offline page (it holds nothing
//     personal) instead of the browser's error.
// An allow-list, not a block-list: a page added later is never cached
// until it's added here on purpose.

/** The first segment of shop URLs; src/features/catalog/paths.ts. */
const STORE_SEGMENT = "store";
/** A slug as the catalogue writes them: lower-case letters, digits, "-". */
const SLUG = /^[a-z0-9-]+$/;

/**
 * Settings the page passes in the worker's own URL
 * (src/features/pwa/service-worker-url.ts):
 * /sw.js?v=<build>&locales=en,kn&default=en
 */
function workerSettings(href) {
  const params = new URL(href).searchParams;
  const listed = (params.get("locales") || "").split(",").filter(Boolean);
  const defaultLocale = params.get("default") || listed[0] || "en";
  return {
    version: params.get("v") || "0",
    locales: listed.length > 0 ? listed : [defaultLocale],
    defaultLocale,
  };
}

/** One set of caches per build: a new build's worker deletes the others. */
function cacheNames(version) {
  return {
    // The offline pages and the files they need, saved at install.
    shell: `thela-shell-${version}`,
    static: `thela-static-${version}`,
    pages: `thela-pages-${version}`,
    images: `thela-images-${version}`,
  };
}

/**
 * How many entries a runtime cache keeps (the oldest written go first), or
 * null for no count limit. Static: none (see the top of the file: a saved
 * page needs its own build files, and the cache is one build's files).
 * A photo evicted before its page only leaves a gap in that page.
 */
function cacheLimit(cacheKey) {
  return { pages: 30, images: 60 }[cacheKey] ?? null;
}

/** The path without its language prefix (/kn/store/x → /store/x). */
function withoutLocale(pathname, locales) {
  const first = pathname.split("/")[1];
  return locales.includes(first)
    ? pathname.slice(first.length + 1) || "/"
    : pathname;
}

/** Is this page load a public shop page we may keep a copy of? */
function isCacheablePage(url, locales) {
  if (url.search !== "") return false;
  const parts = withoutLocale(url.pathname, locales).split("/").filter(Boolean);
  if (parts.length === 0) return true; // the home page
  if (parts[0] !== STORE_SEGMENT || !SLUG.test(parts[1] || "")) return false;
  if (parts.length === 2) return true; // a shop
  return (
    parts.length === 4 &&
    (parts[2] === "c" || parts[2] === "p") &&
    SLUG.test(parts[3])
  );
}

/**
 * Which rule a request follows (see the top of the file).
 * `request`: { method, url, mode, headers: { get(name) } }.
 */
function requestKind(request, origin, locales) {
  if (request.method !== "GET") return "bypass";
  const url = new URL(request.url);
  if (url.origin !== origin) return "bypass";
  if (request.mode === "navigate") {
    return isCacheablePage(url, locales) ? "page" : "private-page";
  }
  // Next.js's in-app navigations and prefetches: data for the router, not
  // files. Left to Next.js, which retries them itself.
  if (request.headers.get("rsc") !== null) return "bypass";
  if (url.pathname.startsWith("/_next/static/")) return "static";
  if (url.pathname === "/_next/image") return "image";
  return "bypass";
}

/** The offline page in the language of the page that failed. */
function offlinePath(pathname, locales, defaultLocale) {
  const first = pathname.split("/")[1];
  return locales.includes(first) && first !== defaultLocale
    ? `/${first}/offline`
    : "/offline";
}

/** Every language's offline page, saved at install, with its language. */
function offlinePages(locales, defaultLocale) {
  return locales.map((locale) => ({
    path: locale === defaultLocale ? "/offline" : `/${locale}/offline`,
    locale,
  }));
}

/**
 * How install asks for one offline page so that the server has no reason
 * to redirect it: in that page's own language (Accept-Language) and without
 * cookies (no NEXT_LOCALE). next-intl's language detection, on once Step 37
 * adds a second language, would otherwise send a Kannada-preferring browser
 * from /offline to /kn/offline.
 */
function offlinePageRequestInit(locale) {
  return {
    cache: "reload", // straight from the server, not the HTTP cache
    credentials: "omit",
    headers: { "Accept-Language": locale },
  };
}

/**
 * A copy that doesn't remember being redirected. A response that followed
 * a redirect can't answer a page load (browsers turn it into a network
 * error, the browser's own error page), so if one arrives anyway (a host or
 * proxy rewriting URLs), its body and headers are saved as a fresh answer.
 */
async function withoutRedirect(response) {
  if (!response.redirected) return response;
  return new Response(await response.blob(), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/** The build files a page's HTML loads (styles, scripts, fonts). */
function staticAssetUrls(html) {
  const found = html.matchAll(/(?:href|src)="(\/_next\/static\/[^"]+)"/g);
  return [...new Set([...found].map((m) => m[1].replaceAll("&amp;", "&")))];
}

/**
 * May this response be saved? Only a complete, same-origin answer the
 * server didn't mark `no-store` (Next.js marks pages rendered per request,
 * like the order page and the admin, that way: a second guard behind the
 * allow-list).
 *
 * What it can't see: an error or "not found" screen streamed into a page
 * after its 200 and headers were sent. Unknown shops, categories and
 * products are answered with a real 404 by src/proxy.ts on page loads, so
 * that's left to rare cases (the database unreachable from the proxy and
 * the page); such a copy is replaced on the next good visit. No header can
 * say it (they're sent first), and the HTML's markers are framework
 * internals; the open fix is the app's error boundaries telling the worker
 * to forget the page (not built yet).
 */
function isCacheableResponse(response) {
  return (
    response.ok &&
    response.type === "basic" &&
    !response.redirected &&
    !/no-store/.test(response.headers.get("cache-control") || "")
  );
}

/** The oldest keys to delete so that at most `max` stay. */
function keysToEvict(keys, max) {
  return keys.slice(0, Math.max(0, keys.length - max));
}

/** Caches of other builds (ours start with "thela-"), to delete. */
function cachesToDelete(allNames, current) {
  const keep = new Set(Object.values(current));
  return allNames.filter(
    (name) => name.startsWith("thela-") && !keep.has(name),
  );
}

// ---------------------------------------------------------------------------
// The worker itself: listeners and cache work (checked in Playwright,
// tests/e2e/pwa.spec.ts, since it needs a real browser).

const settings = workerSettings(self.location.href);
const names = cacheNames(settings.version);

self.addEventListener("install", (event) => {
  event.waitUntil(saveOfflinePages().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const old = cachesToDelete(await caches.keys(), names);
      await Promise.all(old.map((name) => caches.delete(name)));
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const kind = requestKind(
    event.request,
    self.location.origin,
    settings.locales,
  );
  if (kind === "bypass") return; // the browser handles it as usual
  if (kind === "static") event.respondWith(cacheFirst(event));
  if (kind === "image") event.respondWith(networkFirst(event, "images"));
  if (kind === "page") event.respondWith(pageLoad(event, "pages"));
  if (kind === "private-page") event.respondWith(pageLoad(event, null));
});

/**
 * Install: each language's offline page, and the build files it loads.
 * Saved under its own path, never redirected (offlinePageRequestInit,
 * withoutRedirect), so a page load can always be answered with it.
 */
async function saveOfflinePages() {
  const cache = await caches.open(names.shell);
  const pages = offlinePages(settings.locales, settings.defaultLocale);
  for (const { path, locale } of pages) {
    const fetched = await fetch(path, offlinePageRequestInit(locale));
    if (!fetched.ok) throw new Error(`${path} answered ${fetched.status}`);
    const response = await withoutRedirect(fetched);
    const html = await response.clone().text();
    await cache.put(path, response);
    await cache.addAll(staticAssetUrls(html));
  }
}

/** Build files: the saved copy, else the network (then saved). */
async function cacheFirst(event) {
  const saved = await caches.match(event.request);
  if (saved) return saved;
  const response = await fetch(event.request);
  keep(event, "static", response);
  return response;
}

/** Photos: the network (then saved), else the saved copy. */
async function networkFirst(event, cacheKey) {
  try {
    const response = await fetch(event.request);
    keep(event, cacheKey, response);
    return response;
  } catch {
    const saved = await caches.match(event.request, {
      cacheName: names[cacheKey],
    });
    return saved || Response.error();
  }
}

/**
 * Page loads: the network; offline, the saved copy (public pages only,
 * `cacheKey` null for private ones), else the offline page in the page's
 * language. The address bar keeps the page's URL, so "Try again" reloads
 * the page the shopper wanted.
 */
async function pageLoad(event, cacheKey) {
  try {
    const response =
      (await event.preloadResponse) || (await fetch(event.request));
    if (cacheKey) keep(event, cacheKey, response);
    return response;
  } catch {
    // Next.js varies pages on router headers; a page load never sends
    // them, and only page loads are saved here, so Vary can be ignored.
    const match = (url, cacheName) =>
      caches.match(url, { cacheName, ignoreVary: true });
    const saved = cacheKey && (await match(event.request, names[cacheKey]));
    if (saved) return saved;
    const { pathname } = new URL(event.request.url);
    const offline = offlinePath(
      pathname,
      settings.locales,
      settings.defaultLocale,
    );
    return (await match(offline, names.shell)) || Response.error();
  }
}

/** Saves a copy if the rules allow it, without holding up the answer. */
function keep(event, cacheKey, response) {
  if (!isCacheableResponse(response)) return;
  const copy = response.clone();
  event.waitUntil(
    (async () => {
      const cache = await caches.open(names[cacheKey]);
      await cache.put(event.request, copy);
      const limit = cacheLimit(cacheKey);
      if (limit === null) return;
      const old = keysToEvict(await cache.keys(), limit);
      await Promise.all(old.map((key) => cache.delete(key)));
    })().catch(() => {
      // Storage full or a write failed: the page was answered anyway.
    }),
  );
}
