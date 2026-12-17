// Closes the quick view on a client-side navigation to any other shop page
// (a category, search, another product's full page from "See full
// details"...): it matches them all in the @modal slot and renders nothing.
// Without it the pop-up would stay open over the new page. The intercepted
// product route, (.)p/[product], is more specific and wins over this.
export default function ModalCatchAll() {
  return null;
}
