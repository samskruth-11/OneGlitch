// The checkout page's grid, shared by CheckoutView and CheckoutSkeleton so
// nothing moves when the real page replaces the skeleton. A plain module
// (not "use client"), so the skeleton can import it on the server.
//
// Phone: one column, summary first (what you're paying for), then the form.
// Desktop (lg): the form on the left, the summary in a narrower column on
// the right that stays in view (sticky, below the 64px header). The summary
// still comes first in the page's order: it has nothing to focus, so Tab
// goes straight to the form either way.
export const checkoutClasses = {
  grid: "grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:gap-10",
  summary: "lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1",
  details: "lg:col-start-1 lg:row-start-1",
} as const;
