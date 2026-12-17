# Features

One folder per feature: `theme/` (light and dark), `catalog/` (Price, ProductCard, search on the shop page), `catalog-live/` (keeps open shop pages current: a Realtime signal → `router.refresh()`; the client channel and hook, the server sender), `cart/` (quantity rules, QuantityStepper), `checkout/`, `payments/`, `orders/`, `admin/`, `admin-orders/` (the orders board), `admin-products/`, `landing/`, `legal/`, `pwa/` (the service worker's registration, the manifest, app icons, the offline page), `shell/`, `i18n/`. Each is created by the step that first needs it.

Inside a feature folder:

| File pattern | Holds |
|---|---|
| `components/` | React components for this feature. Server Components by default; `"use client"` only where interaction needs it. |
| `*.server.ts` | Code that must never reach the browser. Starts with `import "server-only"`. |
| `schemas.ts` | Zod schemas, shared by forms (client) and server actions (server). |
| `*.ts` | Pure functions (business rules), easy to test. |
| `*.test.ts` | Tests, next to the file they cover. |

A feature may import from `@/lib` and from another feature's public files, never from `app/`.
