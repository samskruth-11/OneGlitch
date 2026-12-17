# OneGlitch

**OneGlitch** gives a small Indian shop (a bakery, a kirana, a florist) its own online store: a catalogue, a cart, UPI and card checkout through Razorpay (test mode), a live order page for the customer, and a live order board for the owner. The storefront is designed for cheap Android phones first; the owner's admin for a laptop or tablet first. Its code name, and this repository's name, is *Thela* (ठेला, a street vendor's handcart). The name shown to users lives in one file, [`src/config/site.ts`](src/config/site.ts).

**Live:** https://thela-wine.vercel.app/ (a portfolio project on Vercel's own address). **Component library (Storybook):** https://thela-storybook.vercel.app/: every component in every state, in light and dark, each with an automated accessibility check. All shops, products, prices and orders are fictional, and payments run in Razorpay's test mode: no real money moves.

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
- **Checkout:** the server works the total out from the database's prices (the browser sends only product ids and quantities), creates the order and a Razorpay order, and opens Razorpay Checkout. A double tap, a refresh or a lost answer never makes a second order.
- **Payments:** a Supabase Edge Function receives Razorpay's webhook, checks its signature, and marks the order paid exactly once, even when the same event arrives twice. Then it sends the receipt email, once.
- **Order page:** a private link per order that updates live as the shop moves it along.
- **Owner admin:** email and password sign-in; "Your shops"; a live orders board, 10 orders a page with page numbers (Kesari Oven has 10,000 made-up orders to try it on), where the owner moves each paid order along (accepted → packed → out for delivery → delivered, or cancelled) and sees the move at once, rolled back if the database refuses it; adding and editing products with photo upload.

## How it's built
- **Next.js (App Router) and TypeScript.** Shop and product pages are pre-built and served from the CDN; a database webhook refreshes a shop's pages when one of its products changes. Only the parts that need the browser (cart, filters, checkout, the live order views) ship JavaScript.
- **Supabase:** Postgres with Row Level Security on every table, so each owner can read and change only their own shop's orders, at the database level. Auth for owners, Realtime for live updates, Storage for photos. Every migration is tried first inside a transaction that is always rolled back, with checks that must pass (and a deliberately broken copy that must fail).
- **Live updates without leaking data:** when an order changes, the database sends an empty "changed" ping (private per shop for the board, keyed to the order's link for the customer); the page then asks for the new state through the normal, access-checked path.
- **Design system:** tokens for colour, type, spacing and motion in light and dark themes (contrast checked by a test), primitives on Radix, and every component documented in Storybook with an automated accessibility check.
- **Security:** inputs checked with Zod on the server, secrets only on the server, signed webhooks, rate-limited checkout, and security headers (CSP, HSTS and others) on every response.

More: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), and every real choice with its alternatives in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Stack
Next.js, React, TypeScript, Tailwind CSS (our own tokens), Radix primitives, sonner, Zustand (cart), TanStack Query (live data), React Hook Form and Zod, next-intl, Supabase (Postgres, RLS, Auth, Realtime, Storage, Edge Functions), Razorpay (test mode), Resend (receipt email), Storybook, Vitest, React Testing Library, Playwright with axe, GitHub Actions, Vercel.

## Quality checks
Every pull request runs, in CI: `npm audit`, formatting, lint, type check, unit and component tests, the production build, every Storybook story in real Chromium with an accessibility check, and Playwright smoke tests with axe. Database checks run with `npm run db:trial`.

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
| `npm run lint` / `npm run typecheck` / `npm run format:check` | The checks CI runs |
| `npm run build` | Production build |
| `npm run storybook` | Component workshop (Storybook): http://localhost:6006 |
| `npm run build-storybook` | Static Storybook in `storybook-static/` |
| `npm run db:trial` | Every database check on the live schema, inside a transaction that is rolled back; `npm run db:trial -- supabase/migrations/<file>.sql` tries a new migration first |
| `npm run db:types` | Regenerates TypeScript types from the Supabase database |
| `npm run db:seed-orders` / `npm run db:unseed-orders` | Adds the 10,000 made-up paid orders to Kesari Oven on the hosted database (safe to run twice), or removes only those (`supabase/demo/`; needs the Supabase CLI linked) |
| `npm run images:upload` | Uploads the product photos in `design/photos/` to Supabase Storage (needs `SUPABASE_SECRET_KEY` in `.env.local`) |

## Not in scope
Real payouts, delivery partners, GST invoices, currencies other than the rupee, store pickup, sharing orders through messaging apps, owners with several shops under one account, saved cards.

## Coming next
Lighthouse budgets in CI, a measured performance pass, and the full Playwright suite on three screen sizes (`docs/SPEC.md` §10, Day 8). The app is English only.

## Documentation
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the app is put together.
- [`docs/DESIGN-SYSTEM.md`](docs/DESIGN-SYSTEM.md): tokens, themes, type, components, and how to extend them.
- [`docs/DECISIONS.md`](docs/DECISIONS.md): every real choice, with the alternatives.
- [`docs/SPEC.md`](docs/SPEC.md): what's being built, and the plan.

The product photos are AI-generated, from one prompt per product in a shared style.
