// The landing page's sections that other pages link to (the site header's
// and footer's links). One list, so a renamed section can't leave a link
// pointing at nothing. The ids are words, so a shared link like
// /#how-it-works says where it goes.
export const LANDING_SECTIONS = {
  shops: "shops",
  howItWorks: "how-it-works",
  owners: "for-shop-owners",
} as const;

export type LandingSection =
  (typeof LANDING_SECTIONS)[keyof typeof LANDING_SECTIONS];

/** A link to one section of the home page, from any page. */
export function landingSectionHref(section: LandingSection): string {
  return `/#${section}`;
}
