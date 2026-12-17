// The app's own details, in one place for both runtimes: the Next.js app
// (through src/config/site.ts) and the Supabase Edge Functions (Deno), which
// can't import from src/. Change one here and every page title, heading,
// footer, share image, error page and email follows (since 11 Dec
// 2026). Nothing else spells them out.
//
// Plain values and no imports, so Node, the browser and Deno all read it.
// Public by design: anything here can reach the browser. Secrets and values
// that differ per environment live in env modules and secrets, not here.
//
// The logo comes later: when it does, its file and alt text go here too.
export const site = {
  /**
   * The app's name: page titles, the home page, the footer, share images,
   * emails. OneGlitch since 11 Dec 2026; the code name and the repository
   * stay "thela".
   */
  name: "OneGlitch",
  /**
   * The live site's address, for links in emails (the receipt's "Track your
   * order"). Emails are only sent by the deployed webhook, which serves the
   * live site, so one fixed value is right here; the app's own pages use
   * NEXT_PUBLIC_SITE_URL, which also covers previews and local runs.
   */
  url: "https://thela-wine.vercel.app",
  /** Where shoppers and shop owners can write to us. */
  supportEmail: "support@oneglitch.tech",
  /**
   * The shops are in India: every time a shopper sees (the receipt, the
   * order page) is shown in IST, whatever the server's or browser's zone.
   * Fixed, not the browser's, so the server's render and the browser's
   * match too.
   */
  timeZone: "Asia/Kolkata",
} as const;
