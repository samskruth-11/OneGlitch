// The app's own details (its name and support email; the logo later). The
// values live in supabase/functions/_shared/site.ts, so the Edge Functions
// (Deno), which can't import from src/, read the very same ones; the app
// imports them from here.
export { site } from "../../supabase/functions/_shared/site";
