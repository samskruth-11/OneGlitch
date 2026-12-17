# `src/` map

| Folder | What lives here | Rule |
|---|---|---|
| `app/` | Routes only: `page.tsx`, `layout.tsx`, `route.ts`. | Stay thin. Read params, call a feature, render. No business logic. |
| `features/` | One folder per feature (catalog, cart, checkout, …). | Owns its components, server code, Zod schemas and tests. See `features/README.md`. |
| `lib/` | Small shared building blocks with no feature knowledge (env, money, Supabase clients). | Must not import from `features/` or `app/`. |
| `components/ui/` | Shared UI primitives (button, input). Created when the first one is needed. | No data fetching. |

Imports flow one way: `app` → `features` → `lib`. Use the `@/` alias (`@/lib/env/public`), never long `../../` paths.
