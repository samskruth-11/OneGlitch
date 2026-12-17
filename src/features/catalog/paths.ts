// The storefront's URLs, in one place: every link, form action and the
// proxy build or read them here, so the URL shape can change in one line
// (it did once: /s/ became /store/ on 8 Dec 2026, with a permanent redirect
// in next.config.ts for old links).
//
// These are paths without a language prefix; pass them through
// getPathname / Link (src/features/i18n/navigation.ts) to add /kn etc.

/** The first segment of every shop URL: /store/<shop>/... */
export const STORE_SEGMENT = "store";

export const shopPath = (shop: string) => `/${STORE_SEGMENT}/${shop}`;

export const categoryPath = (shop: string, category: string) =>
  `${shopPath(shop)}/c/${category}`;

export const productPath = (shop: string, product: string) =>
  `${shopPath(shop)}/p/${product}`;

export const checkoutPath = (shop: string) => `${shopPath(shop)}/checkout`;

/** An order's status page: its link's token is the only key (Step 30). */
export const orderPath = (shop: string, viewToken: string) =>
  `${shopPath(shop)}/order/${viewToken}`;
