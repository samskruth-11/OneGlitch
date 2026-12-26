// Is this shop's saved cart empty? Asked before the first paint, by a small
// inline script, so an empty checkout says so at once. Without it the page
// showed the form's grey shapes until React had loaded (about 4 s on a slow
// phone), then swapped them for a much shorter message and moved the footer.
//
// The steps, on a full page load:
//   1. The server sends both: the skeleton, and the empty state hidden by CSS.
//   2. This script looks in the browser's storage. No lines for this shop:
//      it sets data-cart="empty" on <html>, and CSS shows the empty state
//      instead (Checkout's `in-data-[cart=empty]:` classes).
//   3. React hydrates and reads the cart properly (saved-cart.ts); from then
//      on the attribute is ignored.
//
// It only answers when it's sure. Any line at all, a cart an old tab saved
// under the old key, an order just paid in this tab (the empty state then
// has one more button), or storage that's blocked or unreadable: it leaves
// the skeleton, and React decides as before.
import {
  CART_STORAGE_KEY,
  OLD_CART_STORAGE_KEY,
} from "@/features/cart/cart-store";
import { LAST_ORDER_PREFIX } from "./last-order";

/** Text as a JavaScript string; "<" is escaped so it can't end the tag. */
function scriptValue(value: string): string {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}

/** The script's code. Runs in the page, so it's plain, old JavaScript. */
export function emptyCartScript(shop: string): string {
  return `(function(){try{
var shop=${scriptValue(shop)};
if(sessionStorage.getItem(${scriptValue(LAST_ORDER_PREFIX)}+shop))return;
if(localStorage.getItem(${scriptValue(OLD_CART_STORAGE_KEY)}))return;
var saved=localStorage.getItem(${scriptValue(CART_STORAGE_KEY)});
var state=(saved&&JSON.parse(saved).state)||{};
if((state.carts&&state.carts[shop])||(state.legacy&&state.legacy[shop]))return;
document.documentElement.dataset.cart="empty";
}catch(e){}})()`;
}
