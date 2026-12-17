import { z } from "zod";

/**
 * Settings that are safe for the browser to see.
 *
 * Next.js copies every NEXT_PUBLIC_* value into the JavaScript sent to the
 * browser at build time, so a secret must never go here. Secrets live in the
 * server-only module next door (server.ts).
 */
const publicEnvSchema = z.object({
  // The site's own address, e.g. http://localhost:3000 on this machine.
  // Needed for absolute links: share links, sign-in email links, payment return URLs.
  NEXT_PUBLIC_SITE_URL: z.url({ protocol: /^https?$/ }),
  // The Supabase project's address, e.g. https://<project-ref>.supabase.co.
  NEXT_PUBLIC_SUPABASE_URL: z.url({ protocol: /^https$/ }),
  // Public by design: it only ever acts as the `anon` / `authenticated` roles,
  // so RLS decides what it can do. The prefix check also catches the secret
  // key being pasted here by mistake.
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .startsWith(
      "sb_publishable_",
      "must be the publishable key (sb_publishable_...)",
    ),
});

type SiteUrlSources = {
  NEXT_PUBLIC_SITE_URL?: string;
  NEXT_PUBLIC_VERCEL_ENV?: string;
  NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL?: string;
  NEXT_PUBLIC_VERCEL_BRANCH_URL?: string;
};

/**
 * Picks the site's address. Pure (no process.env inside), so it's easy to test.
 * 1. An explicit NEXT_PUBLIC_SITE_URL wins: this machine, CI, or a custom domain.
 * 2. On Vercel, use the address Vercel itself reports at build time:
 *    production → the project's production domain; preview → that branch's URL.
 *    Vercel gives bare domains, so we add https://.
 * Anything else returns undefined, and the schema check fails loudly.
 */
export function resolveSiteUrl(sources: SiteUrlSources): string | undefined {
  if (sources.NEXT_PUBLIC_SITE_URL) return sources.NEXT_PUBLIC_SITE_URL;

  const host =
    sources.NEXT_PUBLIC_VERCEL_ENV === "production"
      ? sources.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
      : sources.NEXT_PUBLIC_VERCEL_BRANCH_URL;
  return host ? `https://${host}` : undefined;
}

// Each variable is written out in full on purpose: Next.js only swaps in the
// value when it sees the exact text `process.env.NEXT_PUBLIC_...`, so passing
// `process.env` as a whole would leave the browser with `undefined`.
const result = publicEnvSchema.safeParse({
  NEXT_PUBLIC_SITE_URL: resolveSiteUrl({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
    NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL:
      process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    NEXT_PUBLIC_VERCEL_BRANCH_URL: process.env.NEXT_PUBLIC_VERCEL_BRANCH_URL,
  }),
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});

if (!result.success) {
  throw new Error(
    "Missing or invalid environment variables. Copy .env.example to .env.local and fill it in " +
      "(on Vercel the site address is set automatically).\n" +
      z.prettifyError(result.error),
  );
}

export const publicEnv = result.data;
