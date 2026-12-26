# Bugs worth remembering

Any bug that took 30+ minutes. Format:

## YYYY-MM-DD: <short title>
- **Symptom:**
- **Cause:**
- **Fix:**
- **How we stop it coming back:**

## 2026-12-08: "URL data in generateMetadata()" for shop titles (Step 19)
- **Symptom:** In Step 19, giving each shop its own page title with a `generateMetadata` that read the shop from `params` made `next dev` show "Next.js encountered URL data in `generateMetadata()`" (one issue, "Blocking Route"), with `"use cache"` and without; `next build` passed. Shop pages stayed titled "Thela" until Step 24, where the same code raised nothing, and why wasn't known.
- **Cause:** Found 8 Dec 2026 by reproducing it: Step 19's code in a temporary copy of the repo, on its own Next.js (16.5.0), with the title function added. Step 19's shop page was a static placeholder: nothing in its body depended on which shop was in the URL, so Next.js's dev-only "instant navigation" check expected the whole page, title included, to be the same for every shop, and the title was the one thing that wasn't. With one line in the placeholder that read the shop from the URL inside `<Suspense>`, the report went away; with the placeholder put back, it came back (both seen). Today every page under a shop reads the URL in its body, which is why Step 24's titles pass. It isn't the Next.js version: today's code on 16.5.0 raised nothing either, even with `"use cache"` removed, while a deliberately uncached title raised an issue at once (so the check was running). The installed message says it in one line: a page that "already has a genuinely dynamic component" doesn't get this error.
- **Fix:** None needed now: every page under a shop reads the URL in its body. A page that doesn't would use static metadata or the installed guide's marker (`await connection()` in a Suspense'd component).
- **How we stop it coming back:** A comment above the shop layout's `generateMetadata` says when it breaks. `next build` can't catch it: the check's only level today is "warning", "validates in development only" (installed `instant.md`). So the Playwright step (Step 34) loads each kind of page in `next dev` and fails on any Next.js dev issue.

## 2026-12-08: The quick view opened once, then never again for the same product
- **Symptom:** On the shop page, tapping a product opened its quick view; closing it worked. Tapping the same product again changed the URL to the product's, but no pop-up appeared. A different product still opened. Separately, after closing, keyboard focus was on `<body>` instead of the card.
- **Cause:** With Cache Components, Next.js doesn't unmount a route you leave: it hides it with React's `<Activity>` and keeps its state, to show it again as it was (installed docs: `cacheComponents.md`, "Navigation with Activity"). The dialog was uncontrolled (`defaultOpen`); closing set Radix's internal state to closed, and coming back to the same route showed the same component, still closed. The focus problem is Radix's: a modal Dialog returns focus to its trigger on close, and a dialog opened by a route has no trigger. A third thing looked like a bug and wasn't: in a browser tab left in the background, closed dialogs stayed in the page, because Radix waits for the exit animation to end and a hidden tab draws no frames; with animations switched off for the test, they left at once.
- **Fix:** `QuickViewDialog` controls `open` itself and resets it to `true` in a `useLayoutEffect` cleanup, which runs when the route is hidden (the pattern in `preserving-ui-state.md`). The same effect remembers the element focused when the dialog shows (the card link), and `onCloseAutoFocus` sends focus back there.
- **How we stop it coming back:** A story test (`ReturnsFocusToCard`) fails if focus doesn't return (seen to fail without the fix). The reopen case was checked by hand on the production build (open, close, open the same product, close); a Playwright test for it belongs in Step 34. When a component keeps UI state, ask what it should look like when Next.js shows its route again.

## 2026-12-12: CI build failed on the new order status route
- **Symptom:** CI failed three times after Step 30e: `next build` stopped with "Failed to collect configuration for /api/orders/[token]", caused by "Missing or invalid server environment variables". Local builds passed (they have `.env.local`).
- **Cause:** `src/lib/env/server.ts` checked `SUPABASE_SECRET_KEY` when the module was imported. `next build` loads every route handler to read its settings, and the new route imports the admin client, so the check ran during CI's build, where there is no secret on purpose. Until then only server actions imported the admin client, and Next.js doesn't load those during a build, so the problem stayed hidden.
- **Fix:** `serverEnv()` checks the key the first time the admin client is created (as `razorpayKeys()` already did), still naming the variable and never the value. A test imports the module with no key; a production build with the key blanked (`SUPABASE_SECRET_KEY= npm run build`) passes.
- **Lesson:** I didn't check CI after pushing 30e. After every push, read the run's result before moving on.

## 2026-12-12: e2e tests that failed only when the whole suite ran together
- **Symptom:** Step 34d's first full run (84 tests, 8 workers): the cart test failed at "focus on One more" at two widths, though it had passed alone 16 times out of 16; the stepper had appeared, only focus was left behind. Earlier in the same step, axe failed colour-contrast on the home page's theme switch twice in 66 runs.
- **Cause:** Both were timing, not the app at rest. (1) Under heavy parallel load the page hydrates late, and the test pressed + while React was still hydrating; React holds such a press and replays it, and in the middle of hydration focus didn't follow. With the CPU slowed 6× and one worker, an early press was replayed 100–240 ms later with focus right, so a shopper's early tap isn't lost. (2) axe measured the theme switch's "System" segment while its colours were still transitioning into the selected style after hydration (with the wait for the selection alone, 8 runs out of 8 passed).
- **Fix:** `tests/e2e/hydration.ts` (`expectHydrated`) waits until React has hydrated a control before a test presses it; the axe tests wait for each page's hydrated state and run with reduced motion (the app's rule makes transitions instant). Then 252 runs out of 252 passed (the suite three times over).
- **Lesson:** A test that passes alone isn't proven: run the whole suite in parallel, and repeat it (`--repeat-each`), before trusting it. Keyboard focus after a press replayed during hydration, checked 25 Dec 2026 on the built app with the processor slowed 6 times: Enter on "Add", 32 presses from 0 to 900 ms after the button appeared. Focus was on "One more" after all 30 presses that were kept; 2 of the 4 made at 0 ms were lost, before any of the page's code had run.

## 2026-12-12: The first real sign-in failed with a 500, and the board with a Zod error
- **Symptom:** The first sign-in as the demo owner showed a Next.js error: the server action answered 500 with "`import('next/root-params').locale()` was used inside a Server Action". Supabase had accepted the password (the header showed "Sign out" on reload). Then the orders board showed the error page: Zod "expected array, received object" at `payments`. And the dev tools flagged "unstable value `Date.now()` while prerendering" at `AdminAccount`. While looking, the dev server's log showed the action's arguments, password included.
- **Cause:** (1) `signInAction` and `signOutAction` called next-intl's `getLocale()` to build a localized redirect; in Next.js 16 that reads `next/root-params`, which doesn't exist inside a Server Action. The tests only ever reached the refusal path, so the line after a successful sign-in never ran before. (2) `payments.order_id` is unique since Step 28 (`one_payment_per_order`), so PostgREST embeds the payment as an object, not a list; the board's test data assumed a list. (3) Supabase's `getClaims()` reads the clock, and with partial prefetching Next.js may prerender with cookies available. (4) `next dev` logs Server Function calls with their arguments by default.
- **Fix:** (1) `signInAction` returns `{ ok: true, redirectTo }` and the browser navigates with next-intl's router; the sign-out form sends the language as a hidden field; `admin-session.ts` gained action-safe helpers (`getAdminUser`, `findMyShop`) next to the page ones. (2) The row schema accepts a payment as an object or a list (a test with the live shape, seen failing first). (3) `await connection()` before `getClaims()`. (4) `logging: { serverFunctions: false }` in `next.config.ts`. Checked signed in on the dev server: sign-in → "Your shops" → the board ("Live"), "Accept order" moved test order 2E5A0E40 to confirmed in the database with one ping to the board and one to the order page; another shop's board is a not-found page; no dev issues.
- **Lesson:** Code that runs only after a successful sign-in needs a signed-in test before it's called done. Sign in for real earlier, and test request-only paths, not just refusals. Check embedded relationships' shapes against the live API, not a guess.

## 2026-12-12: CI failed on a story after the review fixes (32g)
- **Symptom:** CI (run 48953839501) failed in `npm run test:storybook`: OrdersBoard › Live expected `move(id, "confirmed")` and got `move(id, "placed", "confirmed")`. It was noticed first on the Step 33 branch (stacked on this one).
- **Cause:** 32g added the status the card showed as a new argument; I updated the hook's unit test but ran only `npm test` before pushing, not the story tests, and one story's `play` checked the old call.
- **Fix:** the story expects the new call; all 168 story tests pass locally before the push.
- **Lesson:** after changing a function's signature, run `npm run test:storybook` too, not only `npm test`: stories' `play` steps are tests.

## 2026-12-13: A new service worker didn't take over at once, even with `skipWaiting()` (Step 38k)
- **Symptom:** the e2e "a new build's worker replaces the old one" was flaky (1 in 36 under `--repeat-each 3 --workers 4`; about 1 h to pin down).
- **Cause:** three traps. (1) The page's `controller` switches to the new worker when its activation *starts*, before its activate handler (which deletes the old caches) is done, so waiting on the controller is too early (failed 8/8). (2) Playwright's `page.waitForFunction` does not await an async predicate: the returned Promise counts as truthy, so it passed without waiting. (3) The browser holds the new worker until the old one's fetches in flight are done (seen stuck at "installed" for 6 s+ while photos loaded).
- **Fix:** wait for `networkidle`, then `expect.poll` on `registration.active` until `next:activated`; the poll value names every worker slot. Whole PWA spec `--repeat-each 8 --workers 4`: 96/96. The one 30 s hold seen under load before the `networkidle` wait was not explained further (a request trace of one page found nothing open after 8 s); not seen in 96 runs since.
- **Lesson:** a test that waits for a new worker waits for its `activated` state, not for `navigator.serviceWorker.controller` to change; never pass an async function to `waitForFunction`. Two smaller traps from the same step: Playwright's headless shell reports no installability errors even with no manifest (full Chromium, `channel: "chromium"`, gives the real ones), and a machine's preinstalled Chromium can lag the repo's Playwright.

## 2026-12-13: The orders board crashed ("Something went wrong") once the seed was live (Step 39a, fixed in "39a fix")
- **Symptom:** signed in as Kesari Oven's owner, `/admin/kesari-oven/orders` showed the error page; the server log had a `ZodError` `invalid_format` / `uuid` on `id`.
- **Cause:** the seed made ids with `md5(…)::uuid`. Postgres accepts any 128 bits as a `uuid`, but `orderRowSchema` checks ids with Zod 4's `z.uuid()`, which follows RFC 9562: the version digit (13th) must be 1–8 and the variant digit (17th) 8, 9, a or b. A random md5 breaks that ~97% of the time. The rolled-back trial passed because it only exercised the database's constraints, not the app's schema.
- **Fix:** the seed shapes the hash as a version-4 uuid (`…-4xxx-8xxx-…`, as `gen_random_uuid()` makes); removed and re-seeded live with the clean-up script (0 left, then 10,000 again; 0 seeded ids not v4-shaped, checked by regex). Live for about 25 minutes, demo data only.
- **Lesson:** after seeding, open the screen that reads the data before calling it done.

## 2026-12-13: The orders board's query got slower as the shop's history grew (Step 39b)
- **Symptom:** after seeding 10,000 orders, `EXPLAIN ANALYZE` of the board's 51-row first page took 173.7 ms cold and read all 10,002 payments and deliveries (hash joins), though only 51 rows were shown.
- **Cause:** the RLS policies on `payments` and `order_items` were `order_id in (select o.id from orders o where o.shop_id in …)`: an uncorrelated subquery, so Postgres materialised every order id of the shop into a hash before it could test any row, and with that hash in the plan it preferred full scans.
- **Fix:** migration `20261213100000_order_rls_per_row` (correlated `exists`); 3.2 ms live.
- **Lesson:** found by measuring with realistic volume, not by a failing test: the 5 orders before the seed hid it.

## 2026-12-13: Hook tests that check "nothing changed" passed for the wrong reason (Step 40b, found before commit)
- **Symptom:** the first rollback tests failed (status still the moved one right after the refusal), while "rolls back only its own order" passed although its rollback never ran.
- **Cause:** TanStack Query hands cache changes to React on a timer (`notifyManager` batches them), so reading `result.current` right after an `await` can show the previous render: a "still X" check can pass on stale output.
- **Fix:** checks that something *became* X use `waitFor`; checks that something *stayed* X first let renders flush (`renders()`, a 30 ms `act`); the "own order" test now waits to see the other order moved before refusing it. Each test was then seen to fail against a broken copy.
- **Lesson:** "became X" with `waitFor`, "stayed X" only after letting renders flush.

## 2026-12-13: Focus in the virtualised table was remembered by row number (found in review, fixed in 40d)
- **Symptom (reproduced in a story):** with a row's button focused and scrolled away, a refetch that adds an order on top moved every row down one; the table kept the old row number rendered (now another order), the focused order's row was unmounted, and focus fell to `<body>`. A refetch with fewer orders than the remembered row number crashed the table (`orders[index]!.id` of undefined).
- **Cause:** `focused` stored `data-index`, and `getItemKey` / the row lookup assumed every index is in the list.
- **Fix:** store the order id, resolve it to an index in the range extractor each time, skip it if gone, and guard the key and lookup. (The virtualiser itself went with pages of 10 on 14 Dec 2026.)
- **Lesson:** in a list whose items can move, identify things by their id, never their position.

## 2026-12-14: Light hairlines and a weak focus ring inside the dark band (landing page, L16)
- **Symptom:** a review of the landing page found the owners' band (a `data-theme="dark"` section) drawing its hairlines in light paper-300 and its keyboard focus ring in clay-600, about 2.5:1 against the night background (a focus indicator needs 3:1). axe and the token contrast test both passed.
- **Cause:** the base styles in globals.css (`border-color` for every element, the `:focus-visible` outline) read Tailwind's `--color-border` and `--color-ring`. Tailwind declares those once, on `:root`, as `var(--border)` and `var(--ring)`; a custom property's `var()` is worked out where it's declared, so the copies carry the light values down the whole page. The `data-theme="dark"` section redefines `--border` and `--ring`, but nothing redefines the copies. Utility classes (`border-border`) were fine: with `@theme inline` they read `--border` directly.
- **Fix:** the base rules and the `edge-perforated` utility read `--border`, `--ring`, `--background` and `--foreground` directly, with a comment in globals.css. The owners story now checks the band's border colour and, after a real Tab, its focus ring colour (the check waits for the button's 120 ms outline transition, which first gave a false failure).
- **Lesson:** a nested theme works only for code that reads the semantic variables themselves; anything going through a variable declared on `:root` stays in the page's theme. axe doesn't check focus-ring contrast or border colours, so a theme-in-a-section needs its own colour checks.

## 2026-12-14: Coming back to "Your shops" from a shop's Orders showed only a skeleton "for a while"
- **Symptom (live site):** after Orders, going back to the admin's first page showed loading instead of the shop's buttons.
- **Cause:** the shop list read the session with no cache lifetime, so it was never in the prefetched shell: every link to `/admin` (and a Back after the page had been dropped from memory, which Next.js keeps for 3 routes) waited for a server render. On the PC that's ~220 ms of skeleton; on the live site the render ran in Vercel's iad1 (US) and read the database in Mumbai, after a cold start sometimes, so seconds. Not reproducible as "stuck" on the PC: Back restored the page from memory every time but one.
- **Fix:** `"use cache: private"` (5 minutes) on the list; measured 311 → 5 ms. Took about 2 hours to pin down (reproducing on prod and dev builds, the service worker ruled out, the region found).
- **Lesson:** "slow on live, fine locally" → check where the functions run (`x-vercel-id`) before changing code.

## 2026-12-14: After the cache let page 1 go, coming back showed the minutes-old first read as fresh (found in review)
- **Symptom:** the server's read was the query's `initialData` whenever page 1's entry was created, so after 5 minutes on other pages (the cache's collection time) page 1 came back from that old read and was treated as fresh for 10 s: old statuses, and a move from them refused as stale.
- **Cause:** `initialData` belongs to the first mount only; TanStack Query dates it "now" whenever it's used.
- **Fix:** seed only the first view; tested by removing the entry as the cache would.
- **Lesson:** server-rendered initial data is a snapshot of one moment; never let it re-enter the cache later.

## 2026-12-14: "Go to page N" past the end could loop (found in review)
- **Symptom (from reading the code):** on a pinned page with new orders since, the past-the-end total counted the new orders too, so the offered last page was one too far and itself past the end.
- **Cause:** the fallback count didn't take the pin.
- **Fix:** the same pin on every count of a pinned list; a fake query builder now tests `fetchBoardPage`'s calls.
- **Lesson:** every count of a filtered list uses the same filter, fallbacks included.

## 2026-12-25: A new build published the previous build's products
- **Symptom:** every product was pointed at a new photo in the database and the running site showed it at once, but the next `next build` still wrote the old photo's address into the shop pages. Speed measured on that build hadn't improved, which is how it was noticed.
- **Cause:** a second cache under ours. During `next build`, a `fetch` with no cache setting is kept in `.next/cache/fetch-cache`, so the build's worker processes can share it (Next.js 16.5.3, `patch-fetch.js`, "implicit build-time cache"). The folder survives into the next build, and the entry lives as long as the cached function around it: a day. The catalogue webhook expires our cache's tags, not that folder. Hosts restore `.next/cache` between builds, so a deploy could have published prices or stock up to a day old, until the shop's next change. **Not verified:** whether it ever happened on the live site.
- **Fix:** the public database client sends every read with `cache: "no-store"`. The "use cache" functions around the reads still cache the result; pages are still prerendered. Checked by building again with the old answers still in the folder: the pages had the new photos, and the folder got no new files.
- **How we stop it coming back:** a unit test on the client's reads (`public.test.ts`).
- **Lesson:** after changing data, check the built HTML before trusting a measurement of it.

## 2026-12-26: Every shop page failed where the browser blocks storage
- **Symptom:** with a site's data blocked in the browser, any shop page and the checkout showed the error screen ("Something went wrong") a moment after loading. The console: `TypeError: Cannot read properties of undefined (reading 'hasHydrated')`.
- **Cause:** Zustand's `persist` middleware asks for its storage once. When that throws (reading `window.localStorage` throws in such a browser), it warns, keeps the store working in memory, and never attaches its `persist` API to the store, although the types say it is always there. The cart store's start-up lines called `useCartStore.persist.hasHydrated()` at module load. A throw while a module loads fails every component that imports it, so the header's cart, each Add button and the checkout all failed.
- **Why the tests missed it:** the store's test made `setItem` throw (storage full), never the read of `localStorage` itself.
- **Fix:** run the start-up lines only when `persist` exists; read `localStorage` inside the `try` in `absorbOldCart`. A unit test loads the module fresh with the getter throwing, and a browser test walks shop → cart → checkout that way.
- **Lesson:** code that runs when a module loads has no error boundary of its own: one throw there takes down every page that imports the file. A library's types describe the usual case; check what it does when its set-up fails.
