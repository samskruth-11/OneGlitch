// The @modal slot holds the product quick view (see (.)p/[product]/page.tsx).
// On a full page load Next.js can't know what the slot showed before, so it
// renders this: nothing. That's also why a refreshed or shared product link
// opens the full product page and no pop-up.
export default function ModalDefault() {
  return null;
}
