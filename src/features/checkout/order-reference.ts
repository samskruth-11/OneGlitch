// The order's short reference ("0B7C2F4E"). The code lives in
// supabase/functions/_shared/order-reference.ts so the receipt email (the
// webhook, Deno) shows the same one; the app imports it from here.
export { orderReference } from "../../../supabase/functions/_shared/order-reference";
