// Money as integer paise, formatted one way everywhere. The code lives in
// supabase/functions/_shared/money.ts, so the Edge Functions (Deno), which
// can't import from src/, format prices exactly as the pages do; the app
// imports it from here. Why paise, and the rules: see that file.
export { formatPaise, isPaise } from "../../supabase/functions/_shared/money";
