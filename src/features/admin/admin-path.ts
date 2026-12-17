// Which admin page a URL path is, with or without a language prefix, and
// where to send someone after they sign in. Pure, so the proxy's decisions
// are tested without a request.
//   /admin               → { page: "protected", prefix: "" }
//   /kn/admin/kesari-oven/orders → { page: "protected", prefix: "/kn" }
//   /admin/login         → { page: "sign-in", prefix: "" }
//   /store/kesari-oven, /administrator → null (not the admin)

export const ADMIN_SEGMENT = "admin";
export const SIGN_IN_SEGMENT = "login";

/** Where the admin starts after sign-in when no page was asked for. */
export const ADMIN_HOME = `/${ADMIN_SEGMENT}`;
export const SIGN_IN_PATH = `/${ADMIN_SEGMENT}/${SIGN_IN_SEGMENT}`;

/** A shop's orders board (Step 32) and product list (Step 33). */
export const adminOrdersPath = (shop: string) =>
  `/${ADMIN_SEGMENT}/${shop}/orders`;
export const adminProductsPath = (shop: string) =>
  `/${ADMIN_SEGMENT}/${shop}/products`;

export type AdminPath = {
  page: "sign-in" | "protected";
  /** The language prefix as written ("" or "/kn"), to keep it on redirects. */
  prefix: string;
};

export function adminPathFromUrl(
  pathname: string,
  locales: readonly string[],
): AdminPath | null {
  // Decoded first, as next-intl and the router do: "/%61dmin" reaches the
  // admin, so it must be recognised as the admin here too. A path that
  // can't be decoded is checked as written (next-intl lets it through
  // unrouted, so it reaches no admin page).
  let decoded = pathname;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // malformed escape such as "%E0%A4%A": keep the raw path
  }
  const parts = decoded.split("/").filter(Boolean);
  const prefix =
    parts[0] && locales.includes(parts[0]) ? `/${parts.shift()}` : "";
  if (parts[0] !== ADMIN_SEGMENT) return null;
  const isSignIn = parts[1] === SIGN_IN_SEGMENT && parts.length === 2;
  return { page: isSignIn ? "sign-in" : "protected", prefix };
}

// A made-up origin (".invalid" never resolves), only so `new URL` can read a
// path the way a browser will.
const ANY_ORIGIN = "https://site.invalid";

/**
 * The page to open after sign-in: `next` if it's an admin page on this
 * site, otherwise the admin home. Anything else ("https://evil.example",
 * "//evil.example", "/store/...", "/admin/login") is ignored, so the sign-in
 * link can't be used to send an owner to another site (an open redirect)
 * or round in a loop.
 *
 * How, in order (since 15 Dec 2026: checking the text's first segment
 * let "/admin/..//evil.example" through, which a browser reads as
 * "//evil.example"):
 *   1. Read `next` with the URL parser browsers use. It resolves "." and
 *      ".." (also written "%2e"), turns "\" into "/" and drops tabs and
 *      line breaks, so what we check is what the browser would open.
 *   2. Refuse it if that left this site, has an empty segment ("//"), or
 *      isn't a protected admin page as the proxy sees it (so: not under
 *      /admin, or the sign-in page, however its letters are encoded).
 *   3. Answer with the parsed path, never the text as given.
 */
export function afterSignInPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/")) return ADMIN_HOME;
  let url: URL;
  try {
    url = new URL(next, ANY_ORIGIN);
  } catch {
    return ADMIN_HOME;
  }
  if (url.origin !== ANY_ORIGIN) return ADMIN_HOME;
  const parts = url.pathname.split("/").slice(1); // drop the "" before "/"
  if (parts.at(-1) === "") parts.pop(); // a trailing slash is fine
  if (parts.includes("")) return ADMIN_HOME;
  // Asked the way the proxy asks (adminPathFromUrl decodes "%6C" to "l"
  // before looking), so the two can't disagree: "/admin/%6Cogin" is the
  // sign-in page to the proxy, and letting it through here sent a signed-in
  // owner round in redirects (found in a code review).
  if (adminPathFromUrl(url.pathname, [])?.page !== "protected")
    return ADMIN_HOME;
  return `${url.pathname}${url.search}${url.hash}`;
}
