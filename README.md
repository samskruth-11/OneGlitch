# OneGlitch

**OneGlitch** gives a small Indian shop (a bakery, a kirana, a florist) its own online store: a catalogue, a cart, UPI and card checkout through Razorpay (test mode), a live order page for the customer, and a live order board for the owner. The storefront is designed for cheap Android phones first; the owner's admin for a laptop or tablet first. Its code name, and this repository's name, is *Thela* (ठेला, a street vendor's handcart). The name shown to users lives in one file, [`src/config/site.ts`](src/config/site.ts).

**Live:** https://thela-wine.vercel.app/ (a portfolio project on Vercel's own address). **Component library (Storybook):** https://thela-storybook.vercel.app/: the components and screens in their states, in light and dark, each story with an automated accessibility check. All shops, products, prices and orders are fictional, and payments run in Razorpay's test mode: no real money moves.

<p align="center">
  <img src="docs/images/shop-to-checkout.gif" width="300" alt="On a phone: adding ladi pav to the cart from the shop page, making it two in the cart, and filling in the checkout form">
</p>

| Shop, light | Shop, dark | Product | Order page |
|---|---|---|---|
| <img src="docs/images/shop-phone-light.webp" width="200" alt="Kesari Oven's shop page on a phone in the light theme: search, categories and bread photos with prices"> | <img src="docs/images/shop-phone-dark.webp" width="200" alt="The same shop page in the dark theme"> | <img src="docs/images/product-phone.webp" width="200" alt="The milk bread page on a phone: photo, price and an Add to cart button"> | <img src="docs/images/order-page-phone.webp" width="200" alt="The customer's order page: a list of steps with Packed reached, and what was ordered"> |

The owner's order board, and the landing page:

<img src="docs/images/orders-board.webp" alt="The orders board on a laptop: three orders with address, items, total, status, and a button for the next step">

<img src="docs/images/home-laptop.webp" alt="The landing page on a laptop: the headline The shop down your road, now open online, beside a sample order slip stamped Paid">

(The order page and the board are shown from Storybook, with sample orders; the rest is the running app.)

## Try it: one order, end to end
1. Open the live site, pick **Kesari Oven**, add a few things to the cart, and go to checkout. Any name, a 10-digit mobile number starting 6–9, an email you can read, and an address.
2. Press **Pay**. Razorpay's test window opens: choose **Netbanking**, any bank, then **Success**. The page says "Payment successful", and a receipt arrives by email.
3. Press **Track your order**. The order page updates by itself.
4. In another tab, open `/admin/login` and sign in as Kesari Oven's owner. The sign-in details are shared directly with reviewers, not published here (anyone could change a published password).
5. On **Orders**, press **Accept order**, then **Mark as packed**. Watch the order page in the first tab change within a second or two, without a refresh. Kesari Oven's 10,000 older orders are made up, phone numbers included (90000 00001 onwards): please don't call them.

## What it does
- **Landing page:** what OneGlitch is, with a sample order slip that writes itself (pure CSS, plays once on load, still for "reduce motion"), the shops with their own product photos, how an order travels, a board shop owners can try, and the legal pages (privacy, terms, refunds and cancellations, delivery) in the footer.
- **Storefront:** shop pages with categories, search that filters the shop's own page as you type, with the search and filters kept in the URL (shareable, the back button works), product pages with a share image, a quick-view pop-up, light and dark themes. An open shop page shows a price change or "Sold out today" within seconds of the owner's change, without a reload.
- **Installable and offline:** a web app manifest and icons; a service worker keeps the shop pages you've opened for offline use and shows an offline page for the rest (never a copy of checkout, an order or the admin).
- **Cart:** kept across reloads, one per shop, always at today's prices.
- **Checkout:** the server works the total out from the database's prices (the browser sends only which products, by their database ids, and how many), creates the order and a Razorpay order, and opens Razorpay Checkout. One cart has one checkout, held by the database: a double tap, a refresh, a lost answer or a second tab never makes a second order or a second payment, and an order is replaced only when Razorpay confirms nothing on it can still be paid. A payment counts only once Razorpay has captured it ("Payment on its way" until then).
- **Payments:** a Supabase Edge Function receives Razorpay's webhook, checks its signature, and marks the order paid exactly once, even when the same event arrives twice, with Razorpay's capture time. A payment that matches no order is kept for review. Emails (the receipt, and a refund email when a shop cancels a paid order) go through an outbox table in the same transaction and are retried by a scheduled job, with a key that stops a retry from arriving as a second copy.
- **Order page:** a private link per order that updates live as the shop moves it along.
- **Owner admin:** email and password sign-in; "Your shops"; a live orders board, newest paid first, 10 orders a page with Newest, Previous and Next (Kesari Oven has 10,000 made-up orders to try it on), where the owner moves each paid order along (accepted → packed → out for delivery → delivered, or cancelled) and sees the move at once, rolled back if the database refuses it; adding and editing products with photo upload.

## How it's built

```mermaid
flowchart LR
  shopper["Shopper's phone"]
  owner["Shop owner's laptop"]

  subgraph vercel["Vercel"]
    pages["Shop pages<br/>pre-built, on the CDN"]
    server["Next.js server<br/>checkout, order page, admin"]
  end

  subgraph supabase["Supabase"]
    db[("Postgres<br/>Row Level Security")]
    realtime["Realtime"]
    storage["Storage<br/>product photos"]
    webhook["Edge Function<br/>razorpay-webhook"]
    outbox["Edge Function<br/>email-outbox"]
  end

  razorpay["Razorpay<br/>test mode"]
  resend["Resend<br/>email"]

  shopper -->|browse| pages
  shopper -->|"product ids and quantities"| server
  shopper -->|pay| razorpay
  server -->|"place the order, one transaction"| db
  server -->|create the payment order| razorpay
  razorpay -->|signed webhook| webhook
  webhook -->|"mark paid once, queue the receipt"| db
  db -->|scheduled retry| outbox
  webhook --> resend
  outbox --> resend
  db -->|"empty 'changed' ping"| realtime
  realtime -.-> shopper
  realtime -.-> owner
  owner -->|"own shop only"| db
  owner -->|upload| storage
  storage --> pages
  db -->|"product changed: refresh its pages"| server
```

- **Next.js (App Router) and TypeScript.** Shop and product pages are pre-built and served from the CDN; a database webhook refreshes a shop's pages when one of its products changes. Only the parts that need the browser (cart, filters, checkout, the live order views) ship JavaScript.
- **Supabase:** Postgres with Row Level Security on every table the API can reach (the two rate-limit counters live in a private schema it can't), so each owner can read and change only their own shop's orders, at the database level. Auth for owners, Realtime for live updates, Storage for photos. Every migration is tried first inside a transaction that is always rolled back, with checks that must pass (and a deliberately broken copy that must fail).
- **Live updates without leaking data:** when an order changes, the database sends an empty "changed" ping (private per shop for the board, keyed to the order's link for the customer); the page then asks for the new state through the normal, access-checked path.
- **Design system:** tokens for colour, type, spacing and motion in light and dark themes (contrast checked by a test), primitives on Radix, and the components documented in Storybook with an automated accessibility check (a few that only connect another to the app's data or routing are shown through the one they wrap).
- **Security:** inputs checked with Zod on the server, secrets only on the server, signed webhooks, rate-limited checkout, and security headers (CSP, HSTS and others) on every response.

More: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and every real choice with its alternatives in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## The hard parts
Each is written up, with the alternatives, in [`docs/DECISIONS.md`](docs/DECISIONS.md) under the date and title given.

| Problem | In short | Entry |
|---|---|---|
| Never trust the browser's total | It sends ids and quantities; one database function works out the total from today's prices | 2026-12-10, "What checkout sends, and how a refusal is explained" |
| A webhook that may arrive twice | Signature checked on the raw body; the event id is saved in the same transaction as the payment, so a repeat changes nothing | 2026-12-11, "The Razorpay webhook is a Supabase Edge Function…" |
| The shopper returns before the webhook | The page says the payment is being confirmed and turns to paid by itself | 2026-12-11, "Check Razorpay's signature on our server…" and "Live order status…" |
| Shops kept apart | Row Level Security, with checks that sign in as one shop and find nothing of another's | 2026-12-25, "One list of everything the public roles may do" |
| A cart only the browser knows | The server's HTML is the same for everyone; the saved cart shows right after React starts, with no mismatch | 2026-12-09, "Cart store…"; 2026-12-25, "An empty checkout is known before the first paint" |
| Fonts without a jump | Two self-hosted families, Latin only, with fallbacks of the same size | 2026-12-06, "Fonts through next/font…" |
| Search and filters in the URL | Shareable, and the page stays pre-built | 2026-12-14, "Search runs on the shop's own page, in the browser" |
| 10,000 orders on one board | Pages of 10 read straight from an index, the same work at any depth | 2026-12-24, "The orders board lists and pages by paid time…" |
| A status change shown before it's saved | Rolled back for that order only, if the database refuses | 2026-12-13, "Optimistic moves change the cache…" |
| Pre-built pages with fresh prices | A signed database webhook expires one shop's pages; open pages refresh themselves | 2026-12-07, "Refreshing a shop's cached catalogue…" |

## Measured
Lighthouse 13.9, the middle of three runs on the built app, as a phone on simulated slow 4G, on one Windows laptop, 25 December 2026. These are lab numbers: good for comparing, not a promise about a real phone. "Before" is the same day, before the performance pass.

| Page | Performance, before | Performance, after | Largest paint, before | Largest paint, after | Layout shift, after |
|---|---|---|---|---|---|
| Home | 100 | 100 | 0.9 s | 0.9 s | 0 |
| Shop | 88 | 100 | 3.9 s | 1.3 s | 0 |
| Category | 88 | 100 | 4.0 s | 1.1 s | 0 |
| Product | 96 | 100 | 2.7 s | 1.4 s | 0 |
| Checkout (empty cart) | 84 | 100 | 4.2 s | 0.8 s | 0 (0.098 before) |
| Owner sign-in | 100 | 100 | 0.8 s | 0.8 s | 0 |

Accessibility is 100 on all six. What made the difference: product photos the host can shrink (a card's photo went from 62 KB to 7 KB), and an empty checkout that says so in its first paint. The orders board and a customer's order page need a session or a private link, so they aren't measured.

## Stack
Next.js, React, TypeScript, Tailwind CSS (our own tokens), Radix primitives, sonner, Zustand (cart), TanStack Query (live data), React Hook Form and Zod, next-intl, Supabase (Postgres, RLS, Auth, Realtime, Storage, Edge Functions), Razorpay (test mode), Resend (email), Storybook, Vitest, React Testing Library, Playwright with axe, Lighthouse CI, GitHub Actions, Vercel.

## Quality checks
Every pull request runs three jobs in CI:
- **Checks:** `npm audit`, formatting, lint, type check, unit and component tests (1,542), the production build, and every Storybook story (264) in real Chromium with an accessibility check.
- **End to end:** Playwright at phone, tablet and laptop widths (163 tests), with axe on 13 page states in both themes. The tests of the signed-in admin need an owner's sign-in, which CI doesn't have, so they are skipped there.
- **Lighthouse:** six pages against budgets: performance at least 90, accessibility 100, largest paint within 2.5 s, layout shift within 0.1.

Database checks (permissions, Row Level Security, the order and payment functions) run on the real schema with `npm run db:trial`, by hand with every migration: CI holds no database secret.

## Run it locally
Needs Node 24 and npm.

```bash
npm ci
cp .env.example .env.local   # then fill in the values (see the comments in the file)
npm run dev                  # http://localhost:3000
```

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm test` | Unit and component tests (Vitest, jsdom) |
| `npm run test:storybook` | Every Storybook story as a test in real Chromium, with an accessibility check (needs `npx playwright install chromium` once) |
| `npm run test:e2e` | End-to-end tests (Playwright) at phone, tablet and laptop widths. Run `npm run build` first: Playwright starts `next start` on port 3100 (and `next dev` on 3101 for the dev-only checks) by itself |
| `npm run lighthouse` | The speed and accessibility budgets on six pages, three runs each. Run `npm run build` first, and nothing heavy beside it; reports go to `.lighthouseci/` |
| `npm run lint` / `npm run typecheck` / `npm run format:check` | The checks CI runs |
| `npm run build` | Production build |
| `npm run storybook` | Component workshop (Storybook): http://localhost:6006 |
| `npm run build-storybook` | Static Storybook in `storybook-static/` |
| `npm run db:trial` | Every database check on the live schema, inside a transaction that is rolled back; `npm run db:trial -- supabase/migrations/<file>.sql` tries a new migration first |
| `npm run db:types` | Regenerates TypeScript types from the Supabase database |
| `npm run db:seed-orders` / `npm run db:unseed-orders` | Adds the 10,000 made-up paid orders to Kesari Oven on the hosted database (safe to run twice), or removes only those (`supabase/demo/`; needs the Supabase CLI linked) |
| `npm run images:upload` | Uploads the product photos in `design/photos/` to Supabase Storage (needs `SUPABASE_SECRET_KEY` in `.env.local`) |

## Not in scope
Real payouts, delivery partners, GST invoices, currencies other than the rupee, languages other than English, store pickup, sharing orders through messaging apps, owners with several shops under one account, saved cards. A refund is recorded and emailed but not sent through Razorpay while payments run in test mode.

## Documentation
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the app is put together.
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md): tokens, themes, type, components, and how to extend them.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): every real choice, with the alternatives.
- [`docs/BUGS.md`](docs/BUGS.md): the bugs that took real digging: symptom, cause, fix.
- [`docs/SPEC.md`](docs/SPEC.md): what was planned, and what changed on the way.

The product photos are AI-generated, from one prompt per product in a shared style.
