// Closes the quick view on a client-side navigation to the shop's first
// page (a click on the shop's name in the header). A slot keeps showing its
// last page until a navigation matches something else in it, so the shop
// page needs a match here that renders nothing ([...rest] does the same for
// every other shop page).
export default function ModalShopPage() {
  return null;
}
