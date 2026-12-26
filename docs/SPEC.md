# Thela — spec

The app is called **OneGlitch** since 11 Dec 2026; "Thela" stays the code name and the repository's name, which is what this spec calls it. The name users see lives in `src/config/site.ts`. It's a portfolio project on Vercel's own address, not a live site on a custom domain. The shops and their data are fictional, but **nothing a shopper sees says so**: no "demo", "made up", "fictional" or "test mode" in pages, messages or emails (11 Dec 2026). This spec and the docs still say "demo data" where they mean the seed.

Labels: **To confirm** = library names and behaviour as known when this spec was written; check the installed version's docs before relying on them. **Target** = a goal, not a measured result.

## 1. Pitch
*Thela* (ठेला, a street vendor's handcart) gives a small shop (bakery, kirana, florist, tailor) its own online store: a catalogue in English, a cart, UPI/card checkout through Razorpay, and a live order board for the owner. Responsive on every screen: the customer storefront is designed **mobile-first** (customers mostly shop on cheap Android phones on patchy 4G); the owner's admin is designed **laptop/tablet-first** and still works on a phone.

## 2. What it demonstrates
Next.js App Router and TypeScript; a token-based design system (light and dark themes) with accessible components, each documented and tested in Storybook; Tailwind; client and server state (Zustand, TanStack Query); forms with shared Zod validation; Supabase (Postgres, Row Level Security, Auth, Realtime, Storage); a real payment flow with signed, idempotent webhooks; multi-tenant isolation; all words in one typed message file (next-intl); a PWA; rendering 10,000 rows; performance budgets; Playwright and CI.

## 3. Stack (To confirm: versions checked at setup)
| Layer | Choice | Alternative considered |
|---|---|---|
| Framework | Next.js (App Router, latest stable), React, TypeScript | Vite + React Router: no server rendering out of the box |
| Styling | Tailwind CSS v4 driven by our own design tokens (`@theme`); light and dark themes (`next-themes`) | CSS Modules |
| UI components | shadcn/ui on Radix primitives, restyled to our tokens; variants with `class-variance-authority`; `lucide-react` icons; `sonner` toasts | MUI / Chakra / Mantine: recognisable look, hard to restyle |
| Component workshop | Storybook (`@storybook/nextjs-vite`) with the a11y and Vitest addons; deployed at its own URL | A hand-made `/dev/ui` page |
| Client state | Zustand with `persist` (cart) | Redux Toolkit: more setup for a cart |
| Server state | TanStack Query (admin lists, mutations, optimistic updates) | SWR: fewer mutation tools |
| Forms | React Hook Form + Zod (one schema for client and server) | Formik |
| Backend | Supabase: Postgres, Auth, RLS, Realtime, Storage; `@supabase/ssr` for cookie sessions | Firebase: no SQL |
| Payments | Razorpay **test mode**: Orders API, Checkout, webhooks | Stripe: less common for Indian UPI |
| Words and formatting | `next-intl` with one locale, `en` (English only since 13 Dec 2026: no Kannada or Hindi, no language switcher) | `react-i18next`: weaker App Router integration; plain strings in components: no single place for the words |
| PWA | Web app manifest + Serwist service worker | `next-pwa`: unmaintained |
| Big lists | TanStack Virtual | `react-window` |
| Tests | Vitest, React Testing Library, Storybook story tests, Playwright, `@axe-core/playwright` | Jest |
| CI/CD | GitHub Actions, Vercel previews, Lighthouse CI | |

## 4. Features
**Throughout:** one design system (tokens, light and dark themes, accessible components) used by every screen and documented in Storybook. Every page has designed loading, empty and error states. Demo product photos are AI-generated in one consistent style.

**MVP (Days 1–6):**
1. Three fictional demo shops (e.g. a bakery, a kirana, a florist), each at its own URL.
2. Storefront: categories, search and filters (category, price, in stock) **kept in the URL**, so a filtered view can be shared and survives refresh. Since 14 Dec 2026 search is on the shop and category pages themselves (`?q=…&available=1&sort=…`, filtered in the browser); the old `/search` path redirects there (DECISIONS 2026-12-14).
3. Product page: image, price in ₹, add to cart.
4. Cart: persists across reloads, quantity changes, one cart per shop.
5. Checkout: name, phone, email for the receipt, delivery address (since 16 Dec 2026 four fields: flat/house, street and area, optional landmark, PIN code; saved as one text, DECISIONS 2026-12-16) (delivery only, no pickup) → server creates the order and a Razorpay order → Razorpay Checkout (test mode) → confirmation page.
6. Webhook: verifies Razorpay's signature and marks the order paid **exactly once**, even if the webhook arrives twice.
7. Admin: owner signs in (email and password since 12 Dec 2026, DECISIONS 2026-12-12; the plan was a magic link), sees orders update live, moves the delivery status (placed → confirmed → packed → out for delivery → delivered / cancelled), adds and edits products with image upload. Cancelling a paid order refunds it (recorded, not sent through Razorpay's refund API while payments run in test mode) and emails the shopper (DECISIONS 2026-12-24).
8. Customer order-status page that updates live.
9. Deployed; CI green.

**Polish (Days 7–8):**
10. ~~Kannada and Hindi (UI strings and per-locale product names), language switcher; only the active locale's font is loaded.~~ **Dropped 13 Dec 2026: English only, no language choice** (DECISIONS 2026-12-13).
11. PWA: installable, catalogue browsable offline, offline page for checkout ("you're offline; your cart is saved").
12. Admin orders table with [10,000] seeded demo orders: virtualised, sortable, filter by status, live updates, keyset pagination. **Changed 14 Dec 2026:** each page shows only 10 orders at a time: pages of 10 with page numbers and a total (offset and an exact count), no virtualiser (DECISIONS 2026-12-14). **Changed 24 Dec 2026:** sorted by paid time, newest paid first, in keyset pages of 10 (Newest, Previous, Next) with the range and the total (DECISIONS 2026-12-24).
13. Optimistic status changes that roll back with a toast on error.
14. Performance pass with Lighthouse CI budgets enforced on pull requests.
15. Full Playwright suite on 3 viewports + axe; RLS tests; documentation: README (GIF, architecture diagram, real scores, Storybook link), `docs/ARCHITECTURE.md`, `docs/DESIGN-SYSTEM.md`.

**Out of scope (say so in the README):** real payouts, delivery partners, GST invoices, multiple currencies, store pickup, sharing orders through messaging apps, shop owners with several shops under one account, saved cards.

## 5. Architecture
```
src/
  app/                     routes only: thin, call into features
    [locale]/page.tsx                    landing: what Thela is + demo shops
    [locale]/privacy, terms, refunds, delivery   legal pages, one shared layout (DECISIONS 2026-12-13, "Legal pages")
    [locale]/(storefront)/store/[shop]/page.tsx       storefront (static, revalidated on product change)
    [locale]/(storefront)/store/[shop]/p/[product]/page.tsx
    [locale]/(storefront)/store/[shop]/@modal/(.)p/[product]/page.tsx   quick-view pop-up over the grid (intercepting route)
    [locale]/(storefront)/store/[shop]/checkout/page.tsx
    [locale]/(storefront)/store/[shop]/order/[orderId]/page.tsx   live order status
    [locale]/(admin)/admin/login/page.tsx
    [locale]/(admin)/admin/[shop]/orders/page.tsx
    [locale]/(admin)/admin/[shop]/products/page.tsx
    loading.tsx / error.tsx / not-found.tsx at each level that needs its own
    sitemap.ts  robots.ts  opengraph-image.tsx (per product)
    (the Razorpay webhook is a Supabase Edge Function: supabase/functions/razorpay-webhook, see DECISIONS 2026-12-11)
  components/ui/           design system primitives (shadcn/ui on Radix, our tokens), each with a story
  features/                one folder per feature: components, server code, schemas, tests, stories
    catalog/  cart/  checkout/  payments/  orders/  admin-products/  i18n/
  lib/
    env.ts                 Zod-validated environment (server/client split)
    money.ts               paise helpers (formatting in Indian style: ₹1,23,450.00)
    utils.ts               cn() for merging classes
    supabase/server.ts  supabase/browser.ts  supabase/admin.ts (server-only, service role)
  styles/tokens.css        design tokens: palette → semantic tokens, light + dark
.storybook/                Storybook config (Next.js + Vite)
supabase/
  migrations/              SQL migrations (schema, indexes, RLS)
  seed.sql                 fictional demo data
tests/e2e/                 Playwright
docs/                      SPEC, DECISIONS, BUGS, ARCHITECTURE, DESIGN-SYSTEM
```
Route paths above are To confirm (route groups, parallel and intercepting routes): check the installed Next.js docs when building them. The cart is a slide-over sheet on every shop page rather than its own page.
- Server Components by default. Client Components only for the cart, filter controls, quick-view dialog, theme toggle, checkout widget and admin tables.
- Route protection for `/admin` in Next.js middleware (called `proxy.ts` in newer Next.js versions; To confirm against the installed version) **plus** RLS in the database. The UI check is for UX; the database check is the real one.

## 6. Data model (all money in **paise, integers**)
| Table | Key columns | Notes |
|---|---|---|
| `shops` | id, slug (unique), name, city, created_at | Public read |
| `shop_members` | shop_id, user_id, role (`owner`/`staff`); primary key (shop_id, user_id) | Links Auth users to shops. A table, not a list column: each membership is checked, carries a role and is indexed for RLS |
| `categories` | id, shop_id, slug (unique per shop), name (jsonb, `{"en": …}`; only `en` is used since 13 Dec 2026), sort | Public read. `slug` is what the URL filter uses |
| `products` | id, shop_id, category_id, slug (unique per shop), name (jsonb), description (jsonb), price_paise int, image_path, in_stock, created_at, updated_at | Public read; members write. `(category_id, shop_id)` references `categories(id, shop_id)`, so a product can't use another shop's category |
| `orders` | id uuid, shop_id, customer_name, customer_phone, total_paise, view_token (unique), created_at | What was bought, by whom. Written once, by the server |
| `order_items` | order_id, product_id, product_name (jsonb), qty, unit_price_paise | Name and price copied at order time |
| `payments` | id, order_id, razorpay_order_id (unique), razorpay_payment_id (unique, null until paid), status (`created`/`paid`/`failed`), amount_paise, created_at | Written only by the server and the webhook. No raw Razorpay payload (it carries personal data) |
| `deliveries` | order_id (primary key), shop_id, address, status enum (placed → confirmed → packed → out_for_delivery → delivered / cancelled), updated_at | One per order; delivery only. Members update their shop's. `shop_id` is repeated here (checked against the order) so RLS, the status filter and Realtime's per-shop filter need no join |
| `webhook_events` | event_id (primary key), type, received_at | Idempotency guard |

Indexes on every foreign key and on `orders(shop_id, created_at desc, id)` (keyset pagination), `deliveries(shop_id, status)`, `products(shop_id, category_id)`; since 24 Dec 2026 also `orders(shop_id, paid_at desc, id desc) where paid_at is not null` (the orders board), `products(shop_id, id)` (reading a shop's products in batches), `shops(name, slug)` (the landing page's shop rows) and `payments(order_id) where refund_reason is not null` (counting refunded orders). Every table has RLS switched on in the migration that creates it (no policy = no access), so a table is never open to the public API, even for a moment.

**RLS:** anyone can `select` shops, categories and products (out-of-stock ones too: the storefront shows them with an "Out of stock" label). The API roles get only the table grants they need (`select` for the catalogue); this project gives them nothing on new tables by default. Members can `select` orders, payments and order items, `update` deliveries, and `insert`/`update` products only for shops they belong to. Orders are created only on the server (server action using the service-role key in a server-only module). Customers read their order through an unguessable `view_token`, never by id alone.

## 7. The hard parts (write each up in `docs/DECISIONS.md`)
1. **Never trust the client's total.** The browser sends product ids and quantities only; the server recomputes the total from database prices.
2. **Idempotent webhooks.** Verify the HMAC signature on the raw body; insert the event id into `webhook_events`; process only if that insert succeeds. The unique `razorpay_payment_id` is a second guard. A capture that matches no order (unknown order, a different amount, a second capture on a paid order) is kept in a review table, not dropped; the paid time is Razorpay's capture time (the event's own time), not when the webhook ran. A capture on an order the shop already cancelled, or on a checkout already replaced, is recorded as paid and refunded at once.
3. **Webhook vs redirect race.** The customer may return before the webhook lands: show "confirming payment…", flip to "paid" over Realtime when the order's `payments` row turns `paid`.
4. **Tenant isolation**, proved by a test that signs in as shop A and fails to read or change shop B's orders at the database level.
5. **Hydration.** The persisted cart exists only in the browser; render it without a flicker or a hydration error.
6. **Fonts** (was "Indic fonts" until English only, 13 Dec 2026). Two Latin families self-hosted by `next/font`, subset, with metric-matched fallbacks so text doesn't jump; measure LCP before and after (Step 42). (Measured 25 Dec 2026 with our fonts and with their files blocked: home 0.9 s against 1.2 s, shop 1.3 s in both, no layout shift either way: the fonts don't hold up the first paint.)
7. **URL as state** for filters: shareable, back button works.
8. **10,000 rows:** virtualise, fixed row height, keyset pagination, measure scrolling. (Done in Step 39 with a virtualised table; since 14 Dec 2026 the board shows pages of 10, and the 10,000 rows' cost is in the query: per-row RLS and a measured offset and count. Since 24 Dec 2026 each page is one index range by paid time, whatever its depth, plus two counts.)
9. **Optimistic updates** with rollback (TanStack Query `onMutate` / `onError`).
10. **Static and fresh:** storefronts statically generated and revalidated on demand when a product changes.

## 8. Quality bar
- **Design system:** components use semantic tokens only (no raw colour classes like `bg-orange-500`); both themes meet WCAG AA contrast; every component in `components/ui/` and `features/*/components/` has a story, and its axe check passes; keyboard use and visible focus everywhere.
- **Component tests:** React Testing Library (or story interaction tests) for every interactive component: cart, quantity stepper, filters, forms, dialogs.
- **Vitest:** paise maths, Zod schemas, total recomputation, webhook signature check, idempotency (same event twice → one payment).
- **Database:** RLS tenant-isolation tests.
- **Playwright** at 375 / 768 / 1280 px: browse → filter → cart → checkout (mocked Razorpay in CI) → order page; admin sign-in → status change. Axe on every main page.
- **Lighthouse CI budgets (Target):** Performance ≥ 90 on throttled mobile, Accessibility 100, LCP ≤ 2.5 s, CLS ≤ 0.1. Real numbers go in the README. (Met on all six measured pages, 25 Dec 2026.)
- **Security:** headers set; no secrets client-side; uploads checked for type and size; `npm audit` clean or explained.

## 9. Accounts
GitHub (private repo), Vercel (Hobby, personal non-commercial demo), Supabase (free), Razorpay (test mode only). Keys live only in `.env.local` and the hosts' environment settings.

## 10. Build steps
The "Day" headings group steps by theme; they are not deadlines. Move on to the next step whenever there's time, regardless of the day label.

**Day 1: Foundation**
1. Scaffold: `create-next-app` refuses a folder that already has files, so scaffold into `_scaffold/` inside this repo (TypeScript, App Router, Tailwind, ESLint, `src/`, alias `@/*`, git disabled), move the files up, **keep this repo's `.gitignore`** (merge any missing lines), delete `_scaffold/`. `git init`, first commit.
2. Prettier, strict TypeScript, npm scripts (`lint`, `typecheck`, `format`, `test`).
3. Typed `env.ts` with Zod + `.env.example`.
4. Folder structure (`features/`, `lib/`) and a placeholder home page.
5. Push to the private GitHub repo; link Vercel; first deploy.
6. CI v1: lint, typecheck, build on every push and PR.

**Day 2: Database**
7. Supabase CLI as a dev dependency; link the project; migrations folder.
8. Migration: `shops`, `categories`, `products` + indexes.
9. RLS for public reads.
10. Seed: 3 fictional shops with categories and products.
11. Supabase clients (server, browser, server-only admin) + generated types.

**Day 3: Design system** (renumbered from here on, 5 Dec 2026: see `docs/DECISIONS.md`)
12. Vitest + React Testing Library; `money.ts` (paise, Indian-style ₹ formatting) with tests.
13. Visual direction: 2–3 phone-sized storefront mock-ups; pick one.
14. Design tokens: palette → semantic tokens, light + dark, type scale, radius, shadows, motion in `src/styles/tokens.css` + `@theme`; fonts with `next/font`; replace the scaffold styles; theme toggle; start `docs/DESIGN-SYSTEM.md`.
15. Storybook (Next.js + Vite) with the a11y and Vitest addons; token pages (colours, type); CI builds it.
16. Primitives, part 1: `cn()`, shadcn/ui set-up, Button, Badge, Input + Label, Card, Skeleton, each with a story and tests.
17. Primitives, part 2 (Radix): Dialog, Sheet, DropdownMenu, Toast, each with a story and tests.
18. Product components: Price, ProductCard, QuantityStepper, EmptyState.
19. App shell: storefront header (shop name, cart button, theme toggle), footer; designed `loading`, `error` and `not-found` pages; route groups for storefront and admin.
20. Product photos: generated (AVIF) with an AI image tool from one prompt per product in a shared style, with exact filenames, then checked; the `product-images` Storage bucket set up with public read; the photos uploaded; the seed's photo paths moved from `.webp` to `.avif`; `next/image` set up for Supabase Storage. (The first 4 photos exist in `design/photos/`.)

**Day 4: Storefront**
21. `next-intl` routing with `[locale]` (English only for now).
22. Shop page: product grid as a Server Component, streamed with skeletons, cached per shop and refreshed when a product changes.
23. Category, search and filters in the URL.
24. Product page: pre-built at deploy time, per-product metadata and share image; quick-view pop-up from the grid (intercepting route).
25. Cart store (Zustand + persist) with tests; cart sheet; hydration-safe cart badge; add-to-cart feedback.

**Day 5: Orders and payments**
26. Migration: `orders`, `order_items`, `payments`, `deliveries`, `webhook_events` + RLS.
27. Checkout form (React Hook Form + Zod) and server action that recomputes the total and creates the order.
28. Razorpay order on the server + Checkout widget (test mode).
29. Webhook (a Supabase Edge Function since 11 Dec 2026): signature check + idempotency + tests.
30. Order status page with Realtime.

**Day 6: Admin and MVP live**
31. Magic-link sign-in, `shop_members`, `/admin` route protection.
32. Admin orders list (TanStack Query) + status change.
33. Product create/edit + image upload (type and size checks).
34. Playwright smoke + axe; CI runs unit, component and e2e tests.
35. Security headers; `sitemap.ts` and `robots.ts`.
36. README v1; Storybook deployed. **MVP live.**

**Day 7: Polish**
37. ~~Kannada and Hindi strings and product names; per-locale fonts.~~ Dropped 13 Dec 2026: English only (DECISIONS 2026-12-13).
38. PWA: manifest, service worker, offline page.
39. Seed [10,000] demo orders; virtualised table; keyset pagination. (Built 13 Dec 2026; the table became pages of 10 on 14 Dec 2026.)
40. Optimistic status change with rollback.

**Day 8: Quality and documentation**
41. Lighthouse CI with budgets.
42. Performance pass, measured before and after.
43. Full Playwright on 3 viewports + RLS tests.
44. Documentation: README final (GIF, screenshots, diagram, real numbers, Storybook link), `docs/ARCHITECTURE.md`, `docs/DESIGN-SYSTEM.md` complete, `DECISIONS.md` complete.

## 11. Done when
Live URL works on a real phone; test payment works end to end; CI green; RLS test passes; Lighthouse numbers measured and in the README; Storybook live with every component documented; the 10 hard parts are written up; documentation complete; only fictional demo data anywhere.

## 12. Learn along the way
React deep dive (state, effects, why components re-render, `memo`/`useMemo`/`useCallback`), Server vs Client Components, caching and revalidation, design tokens and theming, accessible components (Radix), Storybook and component testing, Zustand, TanStack Query, forms + Zod, Supabase (RLS, Auth, Realtime), Razorpay webhooks and idempotency, typed message files (next-intl), service workers and PWAs, virtualisation, Playwright.
