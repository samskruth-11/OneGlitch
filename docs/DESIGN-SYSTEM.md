# Design system

How Thela's UI is built. Grows with every design-system step (Steps 14–20). Visual direction: "warm editorial" (DECISIONS, 2026-12-05 and 2026-12-06), drawn as mock-ups first (round 1).

## Rules

- Components use **semantic tokens only**: `bg-background`, `text-muted-foreground`, `border-input`. Never a raw colour or hex value.
- Tailwind's default palette is switched off (`--color-*: initial`), so classes like `bg-orange-500` don't exist. If a style needs a colour that has no token, add a token here first.
- Raw palette colours (`--paper-100`, `--clay-600`...) are plain CSS variables with no Tailwind classes. Only `src/styles/tokens.css` uses them.
- **Text a person typed wraps, however long its words.** A name or an address line can be one valid 100- or 150-letter word. Inside a box whose width is already fixed (a table cell with `min-w-0`), `break-words` (`overflow-wrap: break-word`) is enough. Where the boxes around the text size themselves to their content (a flex or grid item, a centred card), use `wrap-anywhere` (`overflow-wrap: anywhere`): it also lets that size shrink below the longest word, which `break-words` doesn't. Each screen showing typed text has a story with such words at its narrowest width that checks nothing is wider than its frame.

## Tokens

Defined in `src/styles/tokens.css`, imported by `src/app/globals.css`.

### Colour

Two layers: a **palette** (what a colour looks like) and **semantic tokens** (what it is for). Themes swap which palette colour each semantic token points at.

| Token (class) | Used for | Light | Dark |
|---|---|---|---|
| `background` | Page ground | `#F6F1E9` paper | `#17130F` night |
| `foreground` | Headings, names, prices | `#1C1712` ink | `#F3ECE2` sand |
| `body` | Paragraphs, descriptions | `#4F463D` | `#CFC4B6` |
| `muted-foreground` | Meta text: weights, counts, footers | `#6B6157` | `#A89C8E` |
| `card` / `popover` | Raised surfaces, inputs, sheets | `#FFFDF9` | `#211C17` / `#2A241E` |
| `primary` (+ `-foreground`) | Main buttons, cart bar | ink on paper | sand on night |
| `secondary`, `muted`, `accent` | Quiet fills: photo ground, skeletons, hover | `#E8E1D6` | `#2A241E` |
| `brand` (+ `-foreground`) | The clay accent: active tab, cart count | `#A4461E` | `#E58A5E` |
| `brand-soft` (+ `-foreground`) | Notices ("Order a day ahead") | `#F1E2D6` / `#6E2F14` | `#3A2418` / `#F2C2A8` |
| `destructive` (+ `-foreground`) | Errors | `#9B1C1C` | `#F28B82` |
| `border` | Hairlines | `#E3DACD` | `#3A322A` |
| `input` | Field and outline-button borders (3:1 against page, card and popover) | `#93877A` | `#7B6F61` |
| `ring` | Focus ring | `#A4461E` | `#E58A5E` |
| `scrim` | The dimmed layer behind dialogs and sheets | `#1C171273` (ink, 45%) | `#00000099` (black, 60%) |

Names follow shadcn/ui so its components (Step 16) work without renaming. `body` and `brand` are ours.

**How a colour reaches the screen** (the clay accent as the example):

```
palette     --clay-600: #a4461e         what it looks like; no Tailwind class
               ↓
semantic    --brand: var(--clay-600)    in :root (light)
            --brand: var(--clay-400)    in [data-theme="dark"]
               ↓
Tailwind    --color-brand: var(--brand) in @theme inline → bg-brand, text-brand, border-brand
               ↓
component   <span className="bg-brand text-brand-foreground">
```

Switching theme only changes which palette colour `--brand` points at. The class, and the CSS Tailwind generated for it, stay the same.

### Contrast (checked by a test)

`src/styles/tokens.test.ts` reads `tokens.css`, follows each semantic token to its hex value, and checks 23 foreground/background pairs in both themes: text needs 4.5:1 (WCAG AA); the brand fill, the focus ring and field borders need 3:1 (WCAG 1.4.11, non-text contrast). Change a colour so a pair fails and `npm test` (and CI) goes red, naming the pair and its ratio. The maths is in `src/lib/contrast.ts`.

Measured on 6 Dec 2026 (same formula as the test):

| Pair | Light | Dark |
|---|---|---|
| `foreground` on `background` | 15.82 | 15.76 |
| `body` on `background` | 8.21 | 10.76 |
| `muted-foreground` on `background` | 5.38 | 6.87 |
| `muted-foreground` on `card` | 5.95 | 6.28 |
| `muted-foreground` on `muted` | 4.66 | 5.70 |
| `destructive` on `background` | 7.25 | 7.74 |
| `primary-foreground` on `primary` | 15.82 | 15.76 |
| `brand-foreground` on `brand` | 5.75 | 6.88 |
| `brand-soft-foreground` on `brand-soft` | 7.98 | 9.03 |
| `destructive-foreground` on `destructive` | 7.75 | 7.45 |
| `ring` on `background` | 5.38 | 7.15 |
| `input` on `background` (measured 7 Dec 2026) | 3.12 | 3.77 |
| `input` on `card` | 3.45 | 3.45 |
| `input` on `popover` | 3.45 | 3.13 |

Field borders were first the pale `#DDD2C3` / `#4A4036`, at 1.33 and 1.83 on the page: a field could only be found by its label. Since 7 Dec 2026 they're darker and tested; `border` (hairlines that only divide things) stays pale.

The tightest pair is grey meta text on a `muted` fill in light mode (4.66): don't darken `muted` or lighten `muted-foreground`. Step 13's lighter grey `#8C8176` (counts, placeholders) fails at 3.39 on the page, so it isn't a token; placeholders use `muted-foreground`.

### Themes

- Light tokens live in `:root`; dark applies when `<html data-theme="dark">`.
- `dark:` classes follow the same attribute (`@custom-variant dark`), not the operating system setting directly.
- **Who sets the attribute:** `ThemeProvider` (`src/features/theme/components/theme-provider.tsx`, around the whole app in the root layout, `src/app/[locale]/layout.tsx`) uses `next-themes`. Its inline script picks the theme before the first paint: the visitor's stored choice (`localStorage`, key `thela-theme`), or their system setting when they chose "System" or never chose. It also sets `color-scheme`, so native scrollbars and form controls match.
- **The switch:** `ThemeToggle` (`src/features/theme/components/theme-toggle.tsx`): Light, Dark, System as three native radio buttons, styled as one pill-shaped segmented control (selected segment: `primary` fill). `variant="icons"` (the site footer) shows a sun, a moon and a screen in 44px circles; the word stays in each label as `sr-only` text and as the `title` tooltip, so a screen reader and a hovering mouse both get the name.
- **The compact switch:** `ThemeMenu` (`src/features/theme/components/theme-menu.tsx`): an icon button (sun in light, moon in dark, drawn by CSS from `data-theme`, so right on the first paint) that opens a DropdownMenu with the same three choices as radio items. Used in the storefront and admin headers, where three segments don't fit at 360px. Both switches read their choices from `src/features/theme/theme-choices.ts`, and both tick nothing until hydration (`src/lib/use-hydrated.ts`).

### Type

Two families, loaded with `next/font` in `src/styles/fonts.ts` (served from our own domain, Latin subset, metric-matched fallback so text doesn't jump when the font arrives):

| Class | Family | Used for |
|---|---|---|
| `font-sans` (default on `<body>`) | Geist (variable) | Everything in the interface |
| `font-display` | Instrument Serif (one weight, 400) | Shop names, product names, prices, section titles |

Never use `font-semibold` or `font-bold` with `font-display`: there is only one weight, so the browser would fake a bold.

Scale (Tailwind's default sizes are switched off):

| Class | Size / line height | Used for |
|---|---|---|
| `text-xs` | 12 / 1.35 | Badges ("Sold out today") |
| `text-sm` | 13 / 1.45 | Meta: weights, counts, footer |
| `text-base` | 15 / 1.5 | Default interface text, product names on phone |
| `text-md` | 16 / 1.5 | Inputs (16px stops iPhones zooming in), desktop names |
| `text-lg` | 17 / 1.45 | Cart total, intro text |
| `text-xl` | 19 / 1.55 | Shop intro on desktop |
| `text-display-xs` | 22 / 1 | Prices on product cards |
| `text-display-sm` | 26 / 1.05 | Featured price, desktop card price |
| `text-display-md` | 30 / 1.05 | Section titles (phone), featured name |
| `text-display-lg` | 44 / 1 | Section titles (desktop) |
| `text-display-xl` | 48 / 1 | Shop name (phone) |
| `text-display-2xl` | 96 / 0.95 | Shop name (desktop) |
| `text-display-section` | 40 → 64 fluid / 1 | Landing page section titles |
| `text-display-hero` | 48 → 104 fluid / 0.95 | Landing page headline and closing line |

The two fluid sizes use `clamp(smallest, px + vw, largest)`: they grow with the window instead of jumping at a breakpoint, and the px part keeps them growing when someone zooms the browser (vw alone wouldn't).

Font files the home page preloads, measured from the production build on 6 Dec 2026: Geist 29.3 KB and Instrument Serif 15.0 KB (woff2, Latin). Other subsets (Latin Extended and so on) load only if a page uses those characters.

### Shape, depth, motion

| Token | Value | Used for |
|---|---|---|
| `rounded-sm` | 10px | Small controls |
| `rounded-md` | 18px | Product cards (phone) |
| `rounded-lg` | 22px | Cards (desktop), featured photo (phone) |
| `rounded-xl` | 28px | Featured photo (desktop), sheets |
| `rounded-full` | 9999px | Round buttons, badges |
| `shadow-float` | two soft layers | Things floating over photos (add button) |
| `shadow-overlay` | one deep layer | Floating bars and sheets |
| `ease-standard` | `cubic-bezier(0.2, 0, 0, 1)` | Every transition |
| `--duration-fast / -base / -slow` | 120 / 200 / 320 ms | Hover / most changes / sheets |
| `animate-fade-in` / `-fade-out` | 200 / 120 ms | Overlays (the scrim) appearing and leaving |
| `animate-pop-in` / `-pop-out` | 200 / 120 ms, fade + scale from 96% | Dialogs and menus |
| `animate-slide-in-right` / `-out-right`, `-in-bottom` / `-out-bottom` | 320 / 200 ms | Sheets (they travel further) |
| `animate-bump` | 320 ms, swells to 130% and settles | The cart badge after an add (replayed by remounting) |
| `animate-slip-rise`, `-write`, `-appear`, `-stamp`, `-fill-x` | 560 / 380 / 300 / 420 / 700 ms, each element with its own `animation-delay` | The landing page's order slip, its one orchestrated moment (plays once, on load) |

With "reduce motion" on, the base styles cut every animation's duration **and delay**, so something that waits its turn (the slip's stamp) shows at once instead of appearing late.

Tailwind's default radii and shadows are switched off too, so only these exist.

Transitions use the curve and a duration together: `transition-colors duration-(--duration-fast) ease-standard`.

Overlays animate with Radix's `data-state`: `data-[state=open]:animate-pop-in data-[state=closed]:animate-pop-out`. Radix waits for the exit animation before removing the element. Exits are faster than entries. The keyframes are ours (in `tokens.css`), built from the duration and easing tokens, instead of the `tw-animate-css` package shadcn uses.

### Spacing and touch targets

Tailwind's default spacing scale is kept (unlike colours, it isn't switched off): steps of 4px (`p-1` = 4px, `gap-4` = 16px, `min-h-11` = 44px). Use the scale; an arbitrary value like `p-[13px]` puts the layout off the grid.

Anything tappable has at least a 44px target on every screen (usually `min-h-11`; Button's `icon-sm` draws 36px and `sm` 40px, and both widen their target with an invisible ring) (DECISIONS, 2026-12-05 "Visual direction"): thumbs on small phones need the room.

## Adding or changing a token

1. **Check for an existing token first.** Most "new colour" requests are an existing job (`muted`, `border`, `brand-soft`).
2. **Palette** (`tokens.css`, first `:root` block): add the raw colour if no shade fits, named by how it looks (`--clay-300`), in the light or dark list.
3. **Semantic**: add `--name` to **both** `:root` (light) and `[data-theme="dark"]`. A token that exists in only one theme is a bug.
4. **Tailwind**: add `--color-name: var(--name);` to the `@theme inline` block. Now `bg-name`, `text-name` and `border-name` exist.
5. **Contrast**: add every pair the token will appear in to `pairs` in `src/styles/tokens.test.ts`, then run `npm test`. Text needs 4.5:1, UI parts 3:1.
6. **Document it here**: a row in the colour table and its ratios in the contrast table.

Radii, shadows and type sizes go in their own `@theme` blocks (`--radius-*`, `--shadow-*`, `--text-*`) and get a row in their table here. A new shadow or easing name also goes in `src/lib/cn.ts`, so `cn()` knows what it is (see Components below). Type sizes named `display-*` are covered already, and `cn.test.ts` checks every size.

## Using tokens: do and don't

| Do | Don't | Why |
|---|---|---|
| `bg-card text-card-foreground` | `bg-white text-black` | The default palette is off, so those classes make no CSS; token pairs are contrast-checked in both themes. |
| `text-muted-foreground` for quieter text | `opacity-60` on text | Opacity makes contrast depend on whatever is behind the text, so it can't be checked. |
| Let the token switch with the theme | `dark:bg-...` overrides | Tokens already change in dark mode. A `dark:` override usually means a token is missing: add one instead. |
| `rounded-md`, `text-display-sm` | `rounded-[18px]`, `text-[26px]` | Arbitrary values skip the scale, so the same decision ends up written in many places. |
| `font-display` at its single weight | `font-display font-bold` | Instrument Serif has one weight; the browser would fake a bold. |

### Accessibility built into the base styles

- One focus ring for everything focusable, shown for keyboard use only (`:focus-visible`), in the `ring` colour.
- With "reduce motion" turned on in the system, animations and transitions are cut to almost nothing.

## Components

Primitives (Button, Badge...) live in `src/components/ui/`; product components (ProductCard, Price...) in `src/features/*/components/`, built from the primitives. Primitives follow shadcn/ui's structure (`cva` variants, a `data-slot` attribute, `asChild` through Radix `Slot`) but are written by hand with our tokens. The shadcn CLI only previews its current source, `npx shadcn@latest add button --dry-run --view`, because its own files assume classes our theme doesn't have (DECISIONS, 2026-12-06).

Some components draw nothing of their own: they connect a documented one to the router, the database or the browser. They have no story, because their props-only half has it:

| Component | Connects | To |
|---|---|---|
| `Checkout` | CheckoutView | the cart, the order's server action and Razorpay |
| `LiveOrderStatus` | OrderStatusView | the order's live updates |
| `UrlOrdersBoard` | OrdersBoard | the page named in the URL |
| `ProductEditor` | ProductForm | the save actions and the photo upload |
| `SignInPanel` | SignInForm | the sign-in action |
| `ShopSearchSection`, `ShopCategoryNav` | ShopSearch, CategoryNav | the shop's products and categories, on the server |
| `ShopsSection`, `ShopShowcase` | SectionHeading, ShopRows | the cached list of shops |
| `LiveCatalogue`, `ServiceWorkerRegistration`, `ThemeProvider` | nothing on screen | catalogue changes, the service worker, the saved theme |

The orders board's smaller parts (`BoardStatus`, `PageLink`, `SignedOut` in `board-parts.tsx`) are seen in the OrdersBoard stories: Live, Offline, Pages, SessionEndedWhileOpen.

### Combining classes: `cn()`

`cn()` (`src/lib/cn.ts`) joins class names, skips `false`/`null`/`undefined`, and lets a later class beat an earlier one that sets the same property. Components end with `className={cn(defaults, className)}`, so a caller can adjust one: `<Button className="w-full">`.

It has been taught our token names: without that, `cn("text-display-2xl", "text-foreground")` would drop the size, because the class-merging library would read `display-2xl` as a colour.

### Button

`src/components/ui/button.tsx`. Story: "UI/Button" (every variant, sizes, icons, disabled, as a link).

| Variant | Use for |
|---|---|
| `primary` (default) | The main action on a screen: one per view (Add to cart, Checkout). |
| `secondary` | A second action beside the primary one. |
| `outline` | Actions that should be visible but not loud (View cart). |
| `ghost` | Quiet actions in toolbars and lists. |
| `destructive` | Removing something for good (Clear cart). |
| `link` | An action that reads as text. |
| `floating` | A button over a photo (the add button on a product card): raised surface with `shadow-float`. |

| Size | Height | Use for |
|---|---|---|
| `sm` | 40px drawn, 44px target | A row of chips (the shop's categories) |
| `md` (default) | 44px | Most buttons |
| `lg` | 48px | The one big action at the end of a flow (Place order) |
| `icon` | 44 × 44px | Icon-only buttons; always give an `aria-label` |
| `icon-sm` | 36 × 36px drawn, 44 × 44px target | Icon buttons over a photo (the card's + and its stepper), where 44px covers too much of it; `aria-label` as for `icon` |

- No size gives a target under 44px, so the touch-target rule can't be broken by picking a size. `icon-sm` draws a 36px circle and keeps the 44px target with an invisible `::after` ring 4px wider all round (`after:-inset-1`), which takes the taps; the button is `relative` for it. Its icon is 18px (`size-4.5`). A story ("IconSmall") measures both. Added 11 Dec 2026, when the 44px + on the card looked too big.
- `sm` draws 40px and keeps the 44px target with an invisible `::after` ring 2px above and below (`after:-inset-y-0.5`); icons 18px. A story ("Small") measures both. Added 14 Dec 2026 (for smaller category chips). The ring is `absolute` inside the `relative` button, so a parent with `overflow` must leave it room (the category row's `p-1` does).
- There's no `brand` (clay) button: the accent marks state and counts, not actions.
- It's a `type="button"` unless you say `type="submit"`, so a button inside a form doesn't submit it by accident.
- A link that looks like a button: `<Button asChild><a href="/cart">View cart</a></Button>`. It stays a real link (right-click, open in new tab).
- Icons inside get 20px unless they set their own `size-*`. Mark decorative icons `aria-hidden`.
- **`disabled` or `aria-disabled`?** `disabled` for a button that can't be used and isn't where the user's focus is (a form's Save before anything changed). `aria-disabled` (same look: 50% opacity, a "not allowed" cursor) for a button that switches off because it was just pressed, or at a limit: a `disabled` button drops keyboard focus to the page, so the next Tab starts from the top. The caller must ignore presses while it's set (`if (saving) return`), because the button still fires. Used by the orders board's row buttons while a move saves, the quantity stepper at its limits and the pagination's ends (15 Dec 2026).

### Badge

`src/components/ui/badge.tsx`. Story: "UI/Badge". A small label for a status or a count; not interactive, so it's a `<span>` with no touch-size rule.

| Variant | Use for |
|---|---|
| `neutral` (default) | Everyday labels: a category, "Fresh today". |
| `outline` | Facts that should stay quiet: "500 g". |
| `brand` | A count that needs attention: the number on the cart button. |
| `brand-soft` | A highlighted status: "New". |
| `surface` | On a photo: "Sold out today". A solid `card` fill, so the photo can't lower its contrast. |

- Every variant has a 1px border (transparent except `outline`), so badges in a row are the same height.
- A bare number needs words for screen readers. Add them as hidden text, `3 <span className="sr-only">items in cart</span>`, not `aria-label`: some screen readers ignore a label on a plain `<span>`.
- Numbers use `tabular-nums`, so a count changing from 9 to 10 doesn't wobble.

### Input and Label

`src/components/ui/input.tsx`, `src/components/ui/label.tsx`. Stories: "UI/Input" (default, filled, phone, invalid, disabled), "UI/Label".

```tsx
<Label htmlFor="phone">Phone</Label>
<Input id="phone" type="tel" inputMode="numeric" autoComplete="tel"
  aria-invalid={hasError || undefined} aria-describedby="phone-error" />
{hasError && <p id="phone-error" className="text-sm text-destructive">Enter a 10-digit number</p>}
```

- Every field has a visible Label linked with `htmlFor`/`id`. A placeholder is an example, never the label: it disappears as soon as you type.
- 44px high and 16px text (`text-md`): smaller text makes iPhones zoom in when the field is tapped.
- Errors: set `aria-invalid` (the border turns red) and link the message with `aria-describedby`, so a screen reader reads it with the field. The message goes right under the field.
- Use the right `type`, `inputMode` and `autoComplete` (`tel`, `postal-code`, `name`): the phone shows the right keyboard and can fill saved details.
- Label is a native `<label>`, not Radix's: it works without JavaScript and stays a Server Component.

### Textarea

`src/components/ui/textarea.tsx`. Story: "UI/Textarea" (default, filled, invalid, disabled). For text that runs over more than one line. **No screen uses it since 16 Dec 2026:** the checkout's address, its only user, became four Inputs (DECISIONS 2026-12-16). Kept as a primitive on purpose (17 Dec 2026): a design system has a multi-line input, and a product's description would use it.

```tsx
<Label htmlFor="address">Delivery address</Label>
<Textarea id="address" autoComplete="street-address"
  aria-invalid={hasError || undefined} aria-describedby="address-error" />
```

- Input's family: same `input` border, `card` fill, 16px text, red border on `aria-invalid`, focus ring from the base styles.
- At least about 3 lines (`min-h-28`, 112px), and it grows with the text (`field-sizing: content`) up to `max-h-72` (288px), then scrolls. Browsers without `field-sizing` keep the 3-line box and the drag handle (`resize-y`), so nobody is stuck with a box too small to read back what they typed.
- Line breaks are kept and sent as they are; the server trims only the ends.
- Measured in Storybook (10 Dec 2026): 112px with 3 lines, 166px with 6, stops at 288px and scrolls with 20.

### Field

`src/components/ui/field.tsx`. Story: "UI/Field" (default, with hint, with error, with a Textarea). Use it for every form field instead of placing Label, hint and error by hand:

```tsx
<Field id="phone" label="Mobile number" hint="The shop calls this number about your order."
  error={errors.phone?.message}>
  <Input type="tel" autoComplete="tel" {...register("phone")} />
</Field>
```

- It gives the control its `id` (so the Label names it), `aria-describedby` (the error first, then the hint) and `aria-invalid` while there's an error, merged onto the child with Radix Slot, like Button's `asChild`. Don't set `id` or `aria-describedby` on the child: they would replace Field's.
- In a form, build the `id` from React's `useId()` (`` id={`${formId}-phone`} ``), not a fixed word. Next.js keeps a page you leave in the document, hidden, so two forms can be there at once; with a fixed id both labels point at the first form's field, and a screen reader hears "Name Name" there and nothing on the form in front (found in a code review, 15 Dec 2026). The product, checkout and sign-in forms do this; the example above keeps a fixed id only to stay short.
- Order: label, hint, control, error. The hint comes before the control so it's read before typing and a phone's keyboard can't cover it; the error sits right under the control (Input's rule).
- No "required" marks: every checkout field is needed. If a form gets an optional field, mark that one "(optional)" instead.

### Select

`src/components/ui/select.tsx` (Radix Select; a Client Component). Story: "UI/Select" (default, Escape, open, placeholder, invalid, disabled, in a plain form). It replaced NativeSelect on 14 Dec 2026 (a custom dropdown; DECISIONS 2026-12-14, "A custom Select replaces NativeSelect").

```tsx
<Field id="sort" label="Sort">
  <Select options={[{ value: "shelf", label: "Shop order" }]} value={sort} onValueChange={setSort} />
</Field>
```

- Input's box (44px, 16px text, `input` border, red on `aria-invalid`), a chevron, the placeholder in `muted-foreground`.
- The list: `popover` surface, hairline border, `shadow-float`, at least the trigger's width, never taller than the room on screen; options 44px with a tick on the chosen one; highlight `accent`, keyboard ring inside the option (as DropdownMenu). It opens with `pop-in`; there is no exit animation (Radix Select removes the list at once).
- Keyboard from Radix: Enter/Space/arrows open on the chosen option, arrows move, letters jump, Enter chooses, Escape closes, focus returns to the trigger.
- Inside Field: `id`, `aria-describedby`, `aria-invalid` (and `ref`, `onBlur`) go on the trigger. With React Hook Form, use a `Controller` (`useController`), so a server-side error can focus the trigger. With a `name`, a hidden native select sends the value in a plain form.
- No option may have value `""` (Radix uses it to clear): give a "none" choice its own value and map it (the product form's "No category" is `none`, turned back into `""`).
- Radix Select is always modal (it hides the page from screen readers while open), so axe's `aria-hidden-focus` is switched off on the one story that renders it open.

### Checkbox

`src/components/ui/checkbox.tsx` (Step 33f). Story: "UI/Checkbox" (default with keyboard and label-click play test, checked, with hint, disabled).

```tsx
<Checkbox id="in-stock" label="In stock" hint="Untick it when it's sold out." {...register("inStock")} />
```

- The browser's own checkbox (20px, `accent-primary`; the browser picks a tick colour that contrasts with it), **inside** its label, so the whole row, at least 44px high, toggles it.
- `hint` sits under the label, indented to the label's text (`pl-8`), and is linked with `aria-describedby`; `id` is required so the hint's id can be made from it.
- Disabled: the row dims (`has-disabled:opacity-50`) and the cursor says so.
- Native: works before JavaScript, in plain forms, at no cost. Used by the search's Filters sheet ("In stock only") and the product form ("In stock").

### Card

`src/components/ui/card.tsx`: `Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`. Story: "UI/Card" (an order summary, a simple card).

- A raised `card` surface with a hairline border, 22px corners (`rounded-lg`) and **no shadow**: shadows are only for things that float.
- The 20px padding is on `Card`; the parts only stack. A full-bleed photo opts out with `className="p-0"`.
- `CardTitle` is a real heading in the display serif, `h3` unless you pass `as="h2"` or `as="h4"` to fit the page's heading order. `CardDescription` is quieter text (`muted-foreground`), `CardContent` is body text.

### Skeleton

`src/components/ui/skeleton.tsx`. Story: "UI/Skeleton" (a line, a product card).

```tsx
<div role="status" aria-busy="true">
  <span className="sr-only">Loading products</span>
  <Skeleton className="aspect-square w-full" />
  <Skeleton className="h-5 w-3/4" />
</div>
```

- Shape it like the content that replaces it (same size and corners), so nothing jumps when the content arrives. Loading states use skeletons, not a lone spinner.
- Each skeleton is `aria-hidden`. The container says "loading" once, with `role="status"` and hidden text.
- It pulses (`animate-pulse`, `muted` fill); with "reduce motion" on it stays still.

### Container

`src/components/ui/container.tsx`. Story: "UI/Container".

```tsx
<Container as="main" id="main" className="py-6">…</Container>
```

- The content column: 16px side margins on phones, 24px from 640px, 1024px wide at most. Header, main and footer all use it, so their left edges line up at every width.
- `as` picks the element (a landmark like `main`, or a `div` inside a full-width `header`).
- `width="wide"`: 1152px at most, 40px margins from 1024px. The landing and legal pages use it for their header, main and footer (big headlines, shop photos); one page never mixes the two widths.

### Dialog

`src/components/ui/dialog.tsx` (Radix Dialog): `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogTitle`, `DialogDescription`, `DialogFooter`, `DialogClose`. Story: "UI/Dialog".

- For a question that needs an answer before going on ("Remove this item?"). Not for information that could sit on the page.
- **Always give it a `DialogTitle`**: it's the dialog's accessible name. A `DialogDescription` is read with it.
- Radix does the accessibility: focus moves in and stays in, the page behind is hidden from screen readers and doesn't scroll, Escape and a click outside close it, and focus goes back to the button that opened it.
- Centred, with 16px of page on each side of a phone. `size` on `DialogContent`: `md` (default, 448px max) for questions and short forms, `lg` (768px max) for a product quick view. The × button is a 44px ghost Button labelled "Close".
- Never taller than the screen less 16px above and below (`100dvh`, the height the browser's bars leave): longer content scrolls inside the dialog, and the scroll doesn't pass to the page behind (`overscroll-contain`). A story test checks it (seen to fail without: 1,573px tall on a 901px screen).
- Footer actions stack on phones (main action on top) and sit in a row, right-aligned, from 640px up.
- Its tests are the stories' `play` functions, run in Chromium: open, focus inside, Tab stays in, Escape closes, focus returns.

### Sheet

`src/components/ui/sheet.tsx` (Radix Dialog): `Sheet`, `SheetTrigger`, `SheetContent` (`side="right" | "bottom"`), `SheetHeader`, `SheetTitle`, `SheetDescription`, `SheetFooter`, `SheetClose`. Story: "UI/Sheet".

- For something you look at while staying where you are: the cart, filters. Same behaviour as Dialog (it is one underneath), and it reuses Dialog's scrim.
- `right` (default): full height, 384px wide at most. `bottom`: up to 85% of the screen height, rounded top corners, easiest to reach with a thumb.
- `SheetFooter` sits at the bottom however short the content is; long content scrolls inside the sheet.
- The bottom sheet's padding grows to the phone's safe area (`env(safe-area-inset-bottom)`), so the home indicator never covers the last button.

### DropdownMenu

`src/components/ui/dropdown-menu.tsx` (Radix DropdownMenu): `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem` (`variant="destructive"` for red), `DropdownMenuRadioGroup` + `DropdownMenuRadioItem` (one choice, ticked), `DropdownMenuLabel`, `DropdownMenuSeparator`, `DropdownMenuGroup`. Story: "UI/DropdownMenu".

- For a short list of actions (an order's actions) or one choice from a few (sort order). A long list or a form field is a select, not a menu.
- Keyboard: Enter, Space or ↓ opens it; arrows move (disabled items are skipped); a letter jumps; Enter chooses; Escape closes. Focus returns to the trigger.
- **Non-modal by default**: the page isn't hidden from screen readers or scroll-locked while it's open. Radix's modal menu hid the trigger with `aria-hidden` while it stayed focusable, which axe reported (`aria-hidden-focus`).
- Items are 44px high. The keyboard focus ring is drawn just inside the item (`-outline-offset-2`), so it doesn't overlap the next item; hover and arrow-key highlight use the `accent` fill.
- An icon-only trigger needs an `aria-label` that names what it acts on ("Order #1042 actions"), not just "More".

### Toast

`src/components/ui/toaster.tsx` (sonner): `<Toaster />` once near the root (Step 19's shell), then `toast("Added to cart", { action: { label: "Undo", onClick } })` or `toast.error("…")` from anywhere. Story: "UI/Toast".

- For a short confirmation or a problem after an action. Never the only place important information appears: a payment error also shows on the page.
- Bottom centre (where the thumb and eye are on a phone), inverted (`primary` fill), errors in `destructive`. The action button is 44px high.
- Read out by screen readers from a live region labelled "Notifications", without moving focus; Alt+T jumps to it. Closes after 4 s; the timer pauses on hover and focus.
- Error colours are keyed to sonner's `data-type="error"`: a separate error class tied with the toast's own fill and lost. A story test checks the two fills differ.
- Words: say what happened, then what to do ("Couldn't update the cart. Try again."). No "successfully", no "!".

### Testing overlays

Dialogs, sheets and menus are tested with `play` functions in their stories, not in jsdom: the story tests run in real Chromium, where focus, portals, pointer events and animations behave as they do for a shopper. Overlays render in a portal outside the story's root, so find them with `screen`, not `canvas`. A story that starts open (`defaultOpen`) lets the accessibility check run on the open overlay; this was checked by removing the × button's label, which failed `button-name`.

Checking an overlay by eye in a browser tab: when the tab is in the background it draws no frames, so enter animations stay on their first frame (a sheet off-screen, a dialog invisible). Run `document.getAnimations().forEach(a => a.finish())` in the page before measuring or taking a screenshot.

### Breadcrumb

`src/components/ui/breadcrumb.tsx`. Story: "UI/Breadcrumb" (default, top level, long on a phone, loading).

```tsx
<Breadcrumb label="Breadcrumb"
  crumbs={[{ label: "All shops", href: "/#shops" }, { label: "Kesari Oven", href: "/store/kesari-oven" }]}
  current="Breads" />
```

- Where a page sits: links back up, then the page itself as plain text. A `<nav>` landmark with its own name, an `<ol>` inside, `aria-current="page"` on the last item; the "/" dividers are hidden from screen readers.
- One line, never two: on a narrow phone the names shorten with "…" (the first link keeps its width). The page's own name is the heading right below, so nothing is lost. Seen at 320px on a product page: one 44px row, no sideways scroll.
- Small text (`text-sm`, `muted-foreground`; the current page in `foreground`), but each link is 44px tall.
- schema.org `BreadcrumbList` attributes on the same HTML (`itemScope`, `itemProp`, a `<meta>` for each position), so a search engine can show the trail under the page's title; no script.
- **BreadcrumbSkeleton:** one grey line in the same 44px row, for Suspense fallbacks and `loading.tsx` files.
- In a shop, pages use **ShopBreadcrumb** (`src/features/catalog/components/shop-breadcrumb.tsx`), which builds "All shops / the shop / …" with `shopTrail` (`src/features/catalog/shop-trail.ts`, a pure function): `<ShopBreadcrumb shop={shop} page="Checkout" />`; without `page` the trail ends at the shop.

## Product components

Built from the primitives, in `src/features/*/components/`, with stories under "Catalog/" and "Cart/".

### Price

`src/features/catalog/components/price.tsx`. `<Price paise={4550} size="sm" />` shows "₹45.50" in the display serif.

| Size | Type step | Used for |
|---|---|---|
| `sm` (default) | `display-xs`, 22px | Product cards |
| `md` | `display-sm`, 26px | The featured product, the cart total |
| `lg` | `display-lg`, 44px | The product page |

- Takes **paise**, never rupees, and formats with `formatPaise`, so every price on the site looks the same ("₹40", "₹45.50", "₹1,23,450"). An invalid amount throws rather than showing a wrong price.
- Renders `<data value="45.50">`: the machine-readable amount sits next to the text.

### QuantityStepper

`src/features/cart/components/quantity-stepper.tsx`; the rules in `src/features/cart/quantity.ts` (`stepQuantity`, `MAX_QUANTITY` = 20). Story: "Cart/QuantityStepper".

```tsx
<QuantityStepper value={qty} onChange={setQty} itemName="Ladi pav" />
```

- Controlled: the cart owns the number. Used inside Client Components only (its `onChange` can't come from the server).
- A group labelled "Quantity of Ladi pav"; buttons say "One more Ladi pav" and "One fewer Ladi pav". At 1, − becomes a bin labelled "Remove Ladi pav".
- `size`: `md` (default, 44px buttons, 16px number) in the cart sheet and on the product page; `sm` (`icon-sm` buttons, 36px drawn with 44px targets, 14px number) on a product card's photo.
- The number is an `<output aria-live="polite">`, so the new quantity is read out after each press.
- At a limit the button is `aria-disabled` (dimmed, does nothing) rather than `disabled`, which would drop keyboard focus.
- 20 per line at most; the server checks the same limit when the order is placed (Step 27).

### ProductCard

`src/features/catalog/components/product-card.tsx`. Story: "Catalog/ProductCard" (in stock, sold out, long name, the grid).

```tsx
<ProductCard name="Ladi pav" detail="6 pieces" pricePaise={4000} href="/kesari-oven/ladi-pav"
  imageSrc={photoUrl} inStock action={<AddToCartButton … />} priority={index < 4} />
```

- Step 13's design: a square photo (18px corners), the name, a quiet detail line, the price in the serif; the add button (`Button variant="floating" size="icon-sm"`, 36px drawn since 11 Dec 2026) on the photo's bottom-right.
- A **Server Component**: the add button comes in through `action`, so the card ships no JavaScript of its own.
- **One link**, on the name, stretched over the card with `::after`: one tap target, and screen readers hear one link, not two. The keyboard focus ring goes round the whole card (`has-[a:focus-visible]:outline-2`).
- In the page the name comes **before** the photo and the add button (the photo is moved up with `order-first`), so Tab and screen readers meet "Ladi pav" before "Add Ladi pav to cart". A story test checks the order and the ring.
- The photo is decorative (`alt=""`): the name is right there as text. `sizes` matches the grid (half the screen on phones, a quarter from 1024px). Without a photo, the tile shows the name in italic serif.
- Sold out: no add button, a `surface` badge, the photo faded, the text quieter; the link still works.
- The grid: `grid-cols-2 gap-x-3.5 gap-y-5.5 lg:grid-cols-4`.
- The name is an `h3` under a shelf's `h2`; `titleAs="h2"` when the grid sits right under the page's `h1` (a category page, search results), so no heading level is skipped.

### ProductDetail

`src/features/catalog/components/product-detail.tsx`. Story: "Catalog/ProductDetail" (in stock, sold out, minimal).

```tsx
<ProductDetail name="Black forest cake, 500 g" categoryName="Cakes" pricePaise={45000}
  description="Chocolate sponge…" imageSrc={photoUrl} inStock
  breadcrumb={<ShopBreadcrumb shop={shop} between={[category]} page="Black forest cake, 500 g" />}
  facts={[["Delivery", "Across Hubballi"], ["Payment", "UPI or card"]]}
  labels={{ soldOut: "Sold out today" }} action={<AddToCart … />} />
```

- The top of the product page, from Step 13's design: the breadcrumb (a slot, filled with a Breadcrumb ending in the product), then the square photo (28px corners) beside the text from 1024px, above it on phones.
- Text: category in `muted-foreground`, the name as the page's `h1` in the serif (30px, 48px from 1024px), Price at `md` (26px, 44px from 1024px), the description in `body` colour at a readable measure (`max-w-prose`), then a `<dl>` of facts between hairlines.
- Props only, all text passed in (translated by the page), so it has no English built in. The add-to-cart controls come in through `action` (Step 25).
- The photo is decorative (`alt=""`, like the card: the `h1` beside it names the product) and loads first (`priority`): on a phone it's the largest thing on screen. Sold out: a badge by the price, the photo faded, no action.
- Not taken from the phone mock-up: the photo running under floating back and cart buttons. The storefront header already has the cart, and the breadcrumb is the way back.

### ProductQuickView and QuickViewDialog

`src/features/catalog/components/product-quick-view.tsx` (props only) and `quick-view-dialog.tsx` (a Client Component). Story: "Catalog/ProductQuickView" (in stock, sold out, minimal).

```tsx
<QuickViewDialog hasDescription={description !== null}>
  <ProductQuickView name="Black forest cake, 500 g" categoryName="Cakes" pricePaise={45000}
    description="…" imageSrc={photoUrl} inStock href="/store/kesari-oven/p/black-forest-500g"
    labels={{ soldOut: "Sold out today", details: "See full details" }} action={<AddToCart … />} />
</QuickViewDialog>
```

- The product in a pop-up over the grid: a `size="lg"` Dialog (768px), photo left and text right from 640px, one column on phones with room above the photo for the ×.
- The name is the dialog's `DialogTitle` (its accessible name) in the serif; the description is its `DialogDescription`. A product without a description sets `aria-describedby={undefined}` (`hasDescription={false}`), as Radix asks.
- **QuickViewDialog** only opens and closes: it mounts open, and any close (Escape, ×, a tap outside) calls `router.back()`, so the URL returns to the grid's. The browser's Back button closes it too.
- "See full details" is a plain `<a>` (a full page load) styled as an outline Button: the URL is already the product's, and a client-side navigation to it would be intercepted again.
- Its story needs `parameters: { nextjs: { appDirectory: true } }` (App Router hooks) and checks with `waitFor`, because the pop-in animation starts at opacity 0.

### ProductShelf and ProductGrid

`src/features/catalog/components/product-shelf.tsx`. Story: "Catalog/ProductShelf" (default, one product).

- **ProductGrid:** the cards as a `<ul role="list">` on `productGridClasses` (the skeleton's grid, so nothing jumps). `role="list"` keeps the list announced in Safari, which drops it when bullets are styled away.
- **ProductShelf:** a `<section>` named by its `h2` (the category's name) with a ProductGrid under it; the shop's first page shows one per category.
- Cards come ready-made from `buildShelves` / `buildCards` (`src/features/catalog/shelves.ts`): name in the page's language, photo URL, and `priority` for the first four cards on the page.

### CategoryNav

`src/features/catalog/components/category-nav.tsx`. Story: "Catalog/CategoryNav" (all, one category, phone).

- A `<nav>` named "Categories", the links styled as outline pills (`buttonVariants({ variant: "outline", size: "sm" })`, 40px drawn, 44px target). The current one has `aria-current="page"` and is filled through `aria-[current=page]:` classes, so the look follows the attribute screen readers announce.
- Scrolls sideways on phones instead of wrapping; padding keeps focus rings inside the scroll box. `ShopCategoryNav` fills it from the catalogue ("All" plus categories that have products).

### SearchField

`src/features/catalog/components/search-field.tsx`. Story: "Catalog/SearchField" (default, filled, phone).

- A real 48px search box (`type="search"`) with a magnifier icon. Its label, "Search this shop", is a hidden `<label>` repeated as the placeholder (DECISIONS 2026-12-14, "The search field's label is visually hidden"): a search bar with a magnifier is recognised without a visible label, and the page has one field.
- Our own 44px "Clear search" button (not the browser's ×), which keeps focus in the field.

### SearchFilters

`src/features/catalog/components/search-filters.tsx` (a Client Component). Story: "Catalog/SearchFilters" (default, filters on, no match).

- A 48px "Filters" button with a `brand` count badge, read as "Filters 2 filters on" (the name contains the visible number: axe's label-content-name-mismatch caught a first version that didn't). It opens a bottom Sheet, centred and 512px at most from 640px, with Sort (Select) and "In stock only" (Checkbox). No Category: the category row chooses it (DECISIONS 2026-12-14, "The category is the page").
- Choices apply at once; the main button says "Show 9 products" and closes the sheet; "Clear filters" when any is on.
- The sheet has its own visually hidden `role="status"`, filled after a choice made in it ("9 products"), empty on opening: a modal hides the page's status region from screen readers.

### ShopSearch

`src/features/catalog/components/shop-search.tsx` (client), filled by `shop-search-section.tsx` (server). Story: "Catalog/ShopSearch" (default, with filters, no match, category page, phone).

- The search bar and Filters above the category row on the shop page and each category page (a category page searches only its category: "Search Breads").
- Typing or a filter swaps the shelves (kept mounted, `hidden`) for result cards on the same page, at once, in the browser. The count goes into a polite `role="status"` after a 300 ms pause (the visible count is `aria-hidden`, so it isn't read twice); focus stays in the field (a content update, not a change of context: WCAG 3.2.2).
- The address follows with `history.replaceState` (no history entry per letter): typing after the pause or when focus leaves the field, filters and clearing at once.
- No match: EmptyState "No products match" with "Clear search and filters" (focus back to the field).
- The result cards are ProductCards the server drew in advance, with lazy photos; the browser gets only the fields search needs (`FilterableProduct`).

### ShopRows and ShopRowsSkeleton

`src/features/catalog/components/shop-rows.tsx`. Story: "Catalog/ShopRows" (default, loading). The landing page's "Shops open now"; `ShopShowcase` (`shop-showcase.tsx`, async, server) reads `listShopShowcase` and builds each row: names in the page's language, photo URLs, links with the language prefix, and "Breads, Cakes, Biscuits" from the shop's categories (`describeCategories`).

- One wide row per shop between rules (the first ink, the rest hairlines): the name in the display serif (`display-md`, `display-lg` from 640px; an `h3` under the section's `h2`), the city in `muted-foreground`, what it sells in `body`, "Open Kesari Oven" underlined; then up to three square photos (`rounded-md`, `muted` behind them while they load).
- The name is the row's only link, stretched over it with `::after`: one link per shop for a screen reader, the focus ring round the whole row. "Open …" and the photos are decoration (`aria-hidden`, `alt=""`).
- Hover answers the pointer: the name underlines, the photos scale to 103% over `--duration-slow`. Nothing moves on its own.
- Words, then photos on phones; 2/5 words and 3/5 photos from 768px. The skeleton keeps the same rows, announced once. No shops: an EmptyState.

### EmptyState

`src/components/ui/empty-state.tsx` (a primitive: the catalogue, the cart and the admin pages all use it). Story: "UI/EmptyState" (no results, empty cart, no orders).

```tsx
<EmptyState icon={<SearchX />} title="No products match these filters"
  description="Try fewer filters, or clear them to see everything."
  action={<Button variant="outline" onClick={clearFilters}>Clear filters</Button>} />
```

- Every list page has one. Write it as an invitation, not an apology: what's empty, then the one thing to do about it. Skip "Oops" and "Nothing here".
- A round `muted` icon tile (hidden from screen readers), a serif heading (`h2` unless `titleAs` says `h3`, or `h1` when it's the whole page, as on the not-found and error pages), a short line of body text, one action.

### ProductGridSkeleton

`src/features/catalog/components/product-grid-skeleton.tsx`. Story: "Catalog/ProductGridSkeleton".

- Eight grey cards in ProductCard's exact shape, on the same grid. The grid's classes are exported once (`productGridClasses`), and the real grid (Step 22) uses the same constant, so the skeleton can't drift from it.
- Announced once as "Loading products" (`role="status"`); the grey boxes are hidden from screen readers.

### ProductDetailSkeleton

`src/features/catalog/components/product-detail-skeleton.tsx`. Story: "Catalog/ProductDetailSkeleton".

- ProductDetail's shape in grey: a breadcrumb line, the square photo, category, name, price and three lines of description. The grid and photo classes come from ProductDetail (`productDetailClasses`), and the breadcrumb line is BreadcrumbSkeleton (the same 44px row), so the photo box sits at the same place in both.
- Announced once with the label it's given ("Loading product", translated by the page).

### CartButton and CartSheet

`src/features/cart/components/cart-button.tsx` and `cart-sheet.tsx`. Stories: "Cart/CartButton", "Cart/CartSheet".

- **CartButton:** a ghost icon button (bag) with the item count on a `brand` badge over its corner, inside the 44px target. An item is a product, not a unit: 3 loaves of one bread is "1 item" (`itemCount` in `cart.ts`; 11 Dec 2026). The same count is the checkout summary's "1 item". Its name is one hidden string, "Cart" or "Cart, 3 items" (two hidden spans were read as "Cart120 items", caught by a test). The badge is `aria-hidden` and caps at "99+"; the name keeps the exact count (`src/features/cart/cart-count.ts`). No badge while the count is unknown (before hydration) or 0. `bump` (a number) replays `animate-bump` on the badge: each new value is the badge's `key`, so it remounts and the animation starts again; none with reduced motion.
- **CartSheet:** takes `shopName` and `shopSlug`, and reads that shop's count from the cart store (`useCartCount`). The cart button is its `SheetTrigger`, opening a right-hand Sheet "Your cart" ("Delivery only, from Kesari Oven."). Feedback for an add is the badge's bump only, no toast (DECISIONS 2026-12-09); a visually hidden `role="status"` line, always in the page outside the sheet, says "2 items in your cart" (or "Your cart is empty") when the number of items changes, from `useCartFeedback`. One more of a product already in the cart neither bumps nor speaks: the stepper's own number changes and is announced. `useCartFeedback` which listens to store changes so a saved cart showing up after hydration neither bumps nor speaks. With nothing in this shop's cart it shows the EmptyState with "Browse products", which closes the sheet.
- **CartLines** (`cart-lines.tsx`, inside CartSheet): a list "Items in your cart", one row per line from `cartView` (today's catalogue, passed in as `products`). Available: 56px photo, name, "₹40 each", stepper, line total. Sold out today: photo faded as on the card, "Sold out today", a Remove button; not in the subtotal. No longer sold: "An item this shop no longer sells" and Remove. Then the subtotal (`Price md`) and "Pay at checkout, by UPI or card." Names aren't links (a link would navigate under the open sheet). The badge counts every line, sold-out ones too; the subtotal counts only what can be ordered.
- **Go to checkout** (CartSheet, under CartLines): a full-width `lg` primary button that is a real link (`Button asChild` + `next/link`), shown only when something can be ordered. It closes the sheet on click through the sheet's own `open` state (the header stays mounted across pages, so an open sheet would cover the checkout). Not `SheetClose asChild`: that stamps `type="button"` on its child, invalid on a link (found in the browser, 10 Dec 2026; a test checks the link has no `type`).

### AddToCart

```tsx
<AddToCart shop="kesari-oven" slug="ladi-pav" name="Ladi pav" />
<AddToCart shop="kesari-oven" slug="ladi-pav" name="Ladi pav" appearance="page" />
```

`src/features/cart/components/add-to-cart.tsx` (Client Component). Story: "Cart/AddToCart".

- "Add" until the product is in this shop's cart, then the QuantityStepper in the same place (DECISIONS 2026-12-09). `card`: the round `floating` + ("Add Ladi pav to cart", `icon-sm`: 36px drawn, 44px target), becoming a `sm` stepper of the same height with `shadow-float` (a story measures both). `page`: a full-width `lg` "Add to cart", becoming a full-width stepper (same width, measured in a story: nothing shifts).
- **Focus:** the pressed button leaves the page on each swap, so after a swap this control caused, focus moves to the stepper's + (after Add) or back to Add (after − at 1). Found by keyboard in the story; a unit test fails without it. Changes from elsewhere don't take focus.
- **Hydration:** the store reads as empty until hydrated, so every product first renders "Add"; one in the saved cart switches to its stepper right after.
- QuantityStepper's buttons carry `data-step="fewer" | "more"` for this.

### CheckoutForm

```tsx
<CheckoutForm onSubmit={async (customer) => ({ message: "…" })} />
```

`src/features/checkout/components/checkout-form.tsx` (Client Component, React Hook Form). Story: "Checkout/CheckoutForm" (empty, filled, filled on a phone, invalid, a wrong PIN code, address fields refused by the server, a message about the order, placing).

- Three Fields for who is ordering: name (`autoComplete="name"`), mobile (`type="tel"`, `autoComplete="tel"`, with a hint) and email (`type="email"` for the @ keyboard, `autoComplete="email"`, spellcheck off, hint "We email your receipt here."; required since 11 Dec 2026).
- Then the address (since 16 Dec 2026; was one Textarea): a `fieldset` whose `legend` "Delivery address" is `text-base font-medium` (the size of "Your order" on the payment-done card), so a screen reader says the group's name once. Four Fields with an Input each, no hints: "Flat / house no. and building" (`address-line1`), "Street and area" (`address-line2`), "Landmark (optional)" (`address-line3`), "PIN code" (`postal-code`, `inputMode="numeric"`, type text). Phone: one column. From `sm`: landmark and PIN code share a row, 2:1 (`sm:grid-cols-3`, the landmark `sm:col-span-2`), aligned at the top so a message under one doesn't move the other. The `fieldset` has `min-w-0` (a fieldset is otherwise at least as wide as its content). The standard `autocomplete` names let a phone fill all four from its saved address.
- All seven are checked with the server's own `customerSchema`; messages after the first submit, then live as you type; the first wrong field, in the form's order, gets focus (the same for messages the server sends back).
- One full-width `lg` button: `submitLabel` ("Pay ₹85" on the checkout page), "Place order" when not given. While sending it says "Placing your order…" with a spinner (still with reduced motion: `motion-safe:animate-spin` only turns), keeps focus, and ignores a second press.
- A message about the whole order (sold out, try again) is a `role="alert"` line in `destructive` above the button, like a field's message but for the form.
- Words from the `Checkout` messages group (`useTranslations`): the story wraps it in `NextIntlClientProvider`, tests use `renderWithIntl`.

### OrderSummary

```tsx
<OrderSummary view={cartView(lines, products)} />
```

`src/features/checkout/components/order-summary.tsx`. Story: "Checkout/OrderSummary" (default, with items left out).

- A Card titled "Your order" (`h2`) with the item count, one row per line that will be ordered (name, "× 2" in `muted-foreground`, line total as a Price), and the total (`md` Price) under a hairline.
- Lines that won't be ordered (sold out today, no longer sold) sit apart in a `muted` box, "Not in this order", with "These stay in your cart for another day." They're never in the total.
- Built from `cartView`, like the cart sheet, so the rows are exactly what `orderableLines` sends. No photos: the list stays short on a phone.

### CheckoutView and CheckoutSkeleton

`src/features/checkout/components/checkout-view.tsx` (props only: the cart's view, the shop's name and link, `onSubmit`, the placed order), `checkout-skeleton.tsx`, and their shared grid `checkout-layout.ts` (`checkoutClasses`). Story: "Checkout/CheckoutView" (default, empty cart, nothing orderable, placed, loading).

| State | Shows |
|---|---|
| Something to order | OrderSummary and a "Delivery details" Card with CheckoutForm. Phone: one column, summary first. Desktop (`lg`): form on the left, summary in a 24rem column on the right, sticky 96px from the top (below the 64px header). |
| Empty cart | EmptyState "Your cart is empty", "Back to the shop". |
| Only sold-out or removed lines | EmptyState "Nothing here can be ordered today", "Back to the shop". |
| Paid (Razorpay's window reported a payment) | PaymentSuccess (below), from the page's own copy of the order: the cart is already empty. |
| Loading | CheckoutSkeleton on the same grid: each text line is `h-lh` at the real text size. Measured in Storybook at 1280px (10 Dec 2026): both cards at the same place and width as the real ones; the form card 544.7px against 545px. With the email field (11 Dec 2026, a fourth field in the skeleton too): 662.4px against 662.4px. With the four address fields (16 Dec 2026; the skeleton draws the group's title, two full-width fields and the landmark and PIN code row), measured on the dev server, not Storybook: 788px against 788px at 1024px wide; 879px against 897px at 375px, where the mobile number's hint wraps to a second line that the skeleton doesn't draw (an open item). The summary's height follows the cart, so it can't match. |

- The summary comes first in the page's order on every screen (it has nothing to focus, so Tab goes straight to the form); CSS only moves it to the right on desktop.

### PaymentSuccess

`src/features/checkout/components/payment-success.tsx`. Story: "Checkout/PaymentSuccess" (Confirmed, OnItsWay, Failed, LongOrder, LongWords; OnItsWay and Failed replaced NotYetConfirmed on 24 Dec 2026). Redesigned on 11 Dec 2026: the old card said "We're confirming the payment" after a payment that had gone through, and ended in a dead end.

- One centred Card (`max-w-md`, 24px padding, 24px between parts), from top to bottom:
  - a 56px round tile with a tick in `brand-soft` (the accent marks state, as with the cart badge; no new "success" colour), or a clock in `muted` while not confirmed;
  - the heading, "Payment successful" (or "Payment received"), `display-sm` serif, focused on arrival (`tabIndex={-1}`), because the form the shopper was in is gone;
  - one line of thanks with the shopper's name and the shop: "Thank you, Asha Rao. Kesari Oven has your order." (not confirmed yet: "We're confirming your payment with Razorpay; it usually takes a few seconds.");
  - "Your order" in a `muted` panel like a receipt, a `<section>` named by its heading: the reference ("Order 0B7C2F4E", `orderReference`), each line with "× 2", then "Paid" (or "Total") and the server's total as a `md` Price. No per-line prices: the lines are the page's copy, the total is what the server charged, so they can't disagree on screen;
  - a `<dl>`: "Delivering to" (name, then the address with its line breaks kept) and "What happens next" ("Kesari Oven packs your order and brings it to you. If they have a question, they'll call you on 98765 43210.", `formatMobile`);
  - "Track your order" (12 Dec 2026): a full-width `lg` primary link to the live order page (`<shop link>/order/<view token>`), then "Continue shopping" as a full-width `lg` outline link back to the shop, 12px apart.
- Checked in Storybook at 375px in both themes (11 Dec 2026); the story tests' axe check passes.
- The thanks line, the name, the address and each item name use `wrap-anywhere` (23 Dec 2026). Story "LongWords" puts 100- and 150-letter words in a 320px frame and checks the frame isn't scrolled wider; it measured 1,066px of content before, 318px after.
- **Three looks by `status`** (24 Dec 2026; authorised is not paid): **paid** (tick in `brand-soft`, "Payment successful", the total labelled "Paid"); **pending** (clock in `muted`, "Payment on its way", the thanks text ending "your cart stays here until it's done", the total labelled "Total", "Track your order" as before); **failed** (cross in `muted`, "Your payment didn't go through", the refund sentence, "Try again" as the primary button in place of "Track your order", "Continue shopping" outlined, no "What happens next"). The heading area is a polite live region, so the change from pending to paid or failed is announced. New prop `onRetry` (back to the form, cart intact). Stories: `Confirmed`, `OnItsWay`, `Failed` (PaymentSuccess); `Paid`, `PaymentOnItsWay`, `PaymentFailed` (CheckoutView). Seen in Storybook at 375px in both themes (24 Dec 2026): OnItsWay and Failed readable on the cream and the dark card, nothing wider than the frame.

### OrderProgress

`src/features/orders/components/order-progress.tsx`. Story: "Orders/OrderProgress" (Paid, ConfirmingPayment, OutForDelivery, Delivered).

- The order's six steps as a vertical timeline in an ordered list: Order placed, Payment confirmed, Accepted by the shop, Packed, Out for delivery, Delivered.
- A 28px circle per step: **done** is a tick in `brand-soft` (the same tile as the payment-done screen); **in progress** is a clock in `muted`, only on the payment step while it's being confirmed, labelled "Confirming payment" (a clock beside "Payment confirmed" read as a contradiction in the screenshots); **not yet** is a hollow circle with a 2px `input` border (3:1 on the card).
- A 2px line joins each step to the next: `brand` once the next step is done, `border` before.
- The current step (the furthest one done) has `aria-current="step"` and medium weight. Each step's state is written out for screen readers ("Packed, done"), since the tick and colours are `aria-hidden`.

### OrderStatusView

`src/features/orders/components/order-status-view.tsx` (props only). Story: "Orders/OrderStatusView" (Packed, ConfirmingPayment, Paid, OutForDelivery, Delivered, Cancelled, PaymentFailed, Connecting, Offline, UpdateFailed, LongOrder).

- One column, `max-w-lg`, 24px between parts:
  - "Order 0B7C2F4E · Placed 11 Dec, 6:34 pm" (`text-sm`, `muted-foreground`). Times are IST and Indian style through `shopTime`.
  - The status as the page's `h1` (`display-md` serif, "On its way to you") and one line of `body` text. Both are in a polite live region, so a screen reader hears a new status.
  - The freshness line (`role="status"`): a clay dot and "Live: this page updates by itself"; a hollow dot and "Connecting for live updates…" on the first render; "Last checked 6:41 pm" with an outline "Check now" button when offline; a `destructive` line with an alert icon ("Couldn't check for updates. Showing the status from 6:41 pm.") when a fetch failed, with the old status kept.
  - OrderProgress in a Card (`p-6`) with a hidden "Progress" heading. Not shown for a cancelled order or a failed payment: there's nothing to follow.
  - "Your order" in a `muted` panel, as on PaymentSuccess: names in the page's language (`localize`), "× 2", and "Paid" or "Total" with a `md` Price. Nothing personal: the link can be forwarded.
  - "Back to Kesari Oven": a full-width `lg` primary link.
- Checked in Storybook at 375px in light and dark (11 Dec 2026); 15 story tests with axe pass.
- On the page (12 Dec 2026), `LiveOrderStatus` feeds it from the live hook; checked on the dev server at 375px with a real test order, which moved from "Order received" to "Mallige Flowers is getting it ready" without a reload.

### OrderStatusSkeleton

`src/features/orders/components/order-status-skeleton.tsx`. Story: "Orders/OrderStatusSkeleton".

- OrderStatusView's shape in grey: the reference line, the heading, one line of detail, the freshness line, six step rows (a 28px circle and a line) in a Card, the order panel and the button. Text lines are `h-lh` at the real text size.
- Announced once ("Loading your order", `role="status"`); used by the page's Suspense fallback and its `loading.tsx`.
- The not-found case is the EmptyState primitive with an `h1`: "We couldn't find this order", "The link may be incomplete. Open it again from your receipt email.", "Back to the shop".

## Admin components

The owner's screens (Steps 31–32), laptop and tablet first, still usable on a phone. Built from the same primitives and tokens as the storefront; words in the `Admin`, `AdminSignIn` and `AdminOrders` message groups. Stories under "Admin/".

### SignInForm

`src/features/admin/components/sign-in-form.tsx` (props only: `onSubmit`; `SignInPanel` passes the server action). Story: "Admin/SignInForm" (Empty, Invalid, WrongPassword, SigningIn).

- Two Fields in a Card on `/admin/login` (max 384px wide, centred): Email (`type="email"`, `autocomplete="username"`, no spellcheck) and Password (`type="password"`, `autocomplete="current-password"`), so password managers fill them; a full-width `lg` "Sign in" button.
- Checked with the server's schema on submit; the first wrong field gets focus and its message. A refusal from the server ("That email and password don't match an account…", "Too many tries…", "We couldn't sign you in just now…") shows as an alert above the button; the password is cleared and focused, the email kept.
- Pending: a spinner (hidden from screen readers; it doesn't spin when "reduce motion" is on) and "Signing in…"; a second press does nothing.
- The page's loading state is a skeleton of the two fields and the button at their real heights, so nothing moves when the form arrives.

### MyShops

`src/features/admin/components/my-shops.tsx` (Server Component, props only). Story: "Admin/MyShops" (OneShop, SeveralShops, NoShops).

- "Your shops" (`h1` on the page), then a grid of Cards: 1 column, 2 from 640px, 3 from 1024px. Each card: the shop's name as an `h2` in the serif, the user's role as an `outline` Badge ("Owner", "Staff"), one line of hint, then "Orders" (primary), "Products" (outline, Step 33) and "View shop" (ghost, the storefront).
- No shops (signed in, not linked to one): EmptyState "No shop on this account yet" with who can fix it, and no links.
- Loading: one card-sized Skeleton, announced once ("Loading your shops").

### AdminAccount

`src/features/admin/components/admin-account.tsx` (Server Component, in the admin bar inside its own Suspense boundary). No story: it reads the session.

- The signed-in email (`text-sm`, `muted-foreground`, cut with "…" past 192px, hidden below 768px) and a ghost "Sign out" button with an icon. Nothing when signed out (the sign-in page).
- A plain `<form action>` posting to the server action, so it works before JavaScript loads.

### OrdersTable, OrderRowCells, OrderActions, StatusBadge

`src/features/admin-orders/components/orders-table.tsx`, `order-row.tsx` (`OrderRowCells`), `order-actions.tsx`, `status-badge.tsx`. Story: "Admin/OrdersTable" (Laptop, Tablet, Phone, LongAddress…, LongWordsPhone, LongWordsLaptop, ManyItems…, LoadingNext, Saving, RefundedLaptop, RefundedPhone); sample data in `order-fixtures.ts`. They replaced Step 32's OrderCard (removed in Step 39e) and Step 39's virtualised table (pages of 10 since 14 Dec 2026, so no virtualiser).

- **The table:** one page of up to 10 orders, newest paid first (its name: "Paid orders, newest paid first"), as a `role="table"` built from divs (pattern below), header and rows on one CSS grid per breakpoint: laptop 6 columns; tablet 5 with the address under the customer; phone rows stacked like cards. `aria-rowcount` is the whole list + 1 (the header) and each row's `aria-rowindex` counts over the whole list (page 3 starts at row 22). While the next page loads, the old rows stay at full contrast with `aria-busy` and a thin `bg-brand` bar along the top (pattern "Replacing content in place"). Empty: EmptyState "No paid orders yet". `TableSkeleton` (five row outlines) is shared by the route's fallback and the board.
- **A row:** the customer's name with the status badge, "0B7C2F4E · 12 Dec, 11:00 am", the time it was paid (the list's order; since 24 Dec 2026) (`text-sm`, `muted-foreground`, IST; `placedTime` in `orders-table.ts` adds the year only for past years: "31 Dec 2025, 3:00 pm"); the first lines ("2 × Milk bread") and the total as a Price; "Deliver to" with the address (line breaks kept) and the phone as a tap-to-call link; the actions. The name, the address and the item lines use `break-words` inside their `min-w-0` cells, so one long typed word wraps in its column instead of being cut off by the table (the name's since 23 Dec 2026; stories LongWordsPhone and LongWordsLaptop check that no cell is wider than its box).
- **StatusBadge:** placed → `brand` "New" (needs attention); confirmed, packed, out_for_delivery → `brand-soft` "Accepted", "Packed", "Out for delivery"; delivered → `neutral` "Delivered"; cancelled → `outline` "Cancelled". The clay accent marks what's still to do (DECISIONS 2026-12-05, Badge).
- **OrderActions:** the one next step as the main button ("Accept order", "Mark as packed", "Send out for delivery", "Mark as delivered") and a ghost "Cancel order", stacked in the table from `md`. Cancelling asks first in a Dialog ("Cancel this order?", with the customer's name and total, that it can't be undone, and that refunds are made in Razorpay's dashboard): "Keep order" (outline) or "Yes, cancel order" (destructive). Delivered, cancelled and refunded orders have no buttons (a refunded order's delivery may still look open).
- **A refunded row** (24 Dec 2026): under the status badge, a muted note says why the money went back: "Refunded" (the shop cancelled a paid order), or, with a "Replaced" `outline` badge instead of "Cancelled", "By a newer checkout · refunded" (a checkout the shopper replaced, paid late, refunded at once). Stories RefundedLaptop and RefundedPhone (checked at 375 px in both themes); the board's RefundedOrders story shows both through the whole board.
- **While a move saves** (pattern "Pending state of an optimistic change"): the badge already shows the new status, with a quiet "Saving…" (muted text) beside it, and the row's buttons (the next step's) are disabled; no button is relabelled "Saving…".
- **Tap-to-call and its accessible name:** the link shows "98765 43210"; its name is "Call Asha Rao, 98765 43210", with "Call Asha Rao," as `sr-only` text before the number. An `aria-label` of "Call Asha Rao" alone failed axe's label-content-name-mismatch rule: a voice-control user says what they see ("click 98765"), so the visible text must be part of the name. Keep the space outside the hidden span, or the name runs together ("Rao,98765"). **Its target is 44px high** (23 Dec 2026): drawn as a line of text (about 27px, measured), with an invisible `::after` ring 10px above and below, the Button sizes' pattern, so the row doesn't grow. Only plain text lies under the ring. The Tablet and Phone stories check it with `elementFromPoint` 21px above and below the link's centre.

### OrdersPagination

`src/features/admin-orders/components/orders-pagination.tsx`. Story: "Admin/OrdersPagination" (MiddlePage, FirstPage, SecondPage, LastPage, ModifiedClick, Keyboard, KeyboardAtTheEnd, Phone).

- Since 24 Dec 2026 (keyset pages): "Showing 21–30 of 10,003" in muted text, a polite `role="status"`, so a page change is announced (not on first load); then Newest (`ghost`, `ChevronsLeft`; only when Previous isn't page 1 already), Previous and Next (outline buttons with chevrons; at either end the same focusable `<a>` marked `aria-disabled`, no `href`). No page numbers: keyset pages can't jump. In a `<nav>` named "Pagination". Wraps on a phone; checked at 375 px in both themes.
- Before 24 Dec 2026 it showed page numbers (1 … 5 [6] 7 … 1,001, the current one `primary` with `aria-current="page"`; "Page 3 of 1,001" on a phone).
- Pattern "Pagination" below. Words in `AdminOrders.pagination`.

### OrdersBoard

`src/features/admin-orders/components/orders-board.tsx` (connected through `useShopOrders`; fakes passed as `deps` in stories), its parts in `board-parts.tsx`, and `UrlOrdersBoard` (`url-orders-board.tsx`: the page's cursor in the URL). Story: "Admin/OrdersBoard" (Live, Offline, MoveShowsAtOnce, MoveRefused, MoveFailed, Pages, PreviousAtTheNewest, NewOrdersWhileOnPage2, RefundedOrders, PastTheEnd, PageFailed, Loading, Empty).

- Under the page's "Orders" heading and the shop's name: the freshness line (`role="status"`, so new orders don't interrupt a screen reader): a clay dot and "Live: new orders and changes show up by themselves"; a hollow dot and "Connecting…" or "Not connected. Checking every 30 seconds." with an outline "Check now"; a `destructive` line with an alert icon when a refetch failed (the orders stay).
- On a later page, when paid orders have come in since: "2 new paid orders have come in." ("1 new paid order has come in.") with "Show newest" beside it (a real link; the rows under the owner don't move, the range does). The words fit both a page reached from page 1 and one opened directly from a link.
- Then OrdersTable and OrdersPagination. States: a page that failed to load, with "Try again"; past the oldest order, "No older orders" / "This link goes past your oldest paid order." with "Back to newest orders" (before 24 Dec 2026: "No orders on this page" with "Go to page N"); EmptyState "No paid orders yet". A Previous page that reaches the top becomes page 1, replacing the history entry (story PreviousAtTheNewest).
- Toasts (the admin layout's `<Toaster>`): "Asha Rao's order: Packed" after a saved move; a refusal says why and that the change was undone ("That order has already moved on. The list is up to date now.", "isn't paid yet", "isn't on this shop's list any more", or check your connection).
- Loading (the page's Suspense fallback): `TableSkeleton`, announced once ("Loading orders").
- Stories dismiss every toast before they start: a global store (toasts) carries over between stories, and one story's toast had satisfied the next story's check.

### Admin table patterns

- **A table built from divs with ARIA roles.** Used while the table was virtualised (absolutely positioned rows break `<table>` layout) and kept since: `role="table"` + `aria-label`, `role="rowgroup"`, `role="row"` with `aria-rowindex`, `role="columnheader"`/`role="cell"`. Every row is its own CSS grid with the same template, so **no track may be `auto`** (a row's content would set its own column widths): only `fr`, `minmax(0, …fr)` and fixed widths. The header row is `sr-only md:not-sr-only` (on a phone the stacked cells need no headers on screen, but a screen reader still gets them).
- **Pagination.** Real links (`href`), so a new tab and copying work; a plain click is handled in place (`isPlainClick`: left button, no Ctrl/Cmd/Shift/Alt), modified clicks are left to the browser; Previous/Next keep their place at either end: the same `<a>` without `href`, `role="link"`, `tabIndex={0}`, `aria-disabled="true"`, so focus stays on it when it becomes disabled and the bar doesn't jump; focus stays on the link pressed and the table's top scrolls into view (instant with reduced motion).
- **Replacing content in place.** Keep the old content at full contrast, mark the region `aria-busy`, and show a thin `bg-brand` bar along its top (`motion-safe:animate-pulse`). Not opacity: faded text fails AA (axe caught rows faded to 60%).
- **Pending state of an optimistic change.** Show the new value at once, a quiet "Saving…" (muted text) next to it, and disable the controls that would act on it; the outcome is a toast (a live region), and a refusal's toast says the change was undone.
- **Dates in admin tables:** `placedTime` adds the year only for past years, in IST.

## Admin products (Step 33)

Laptop and tablet first, still one column on a phone. Stories under "Admin/"; words in the `AdminProducts` group.

### AdminBackLink

`src/features/admin/components/admin-back-link.tsx`. Story: "Admin/AdminBackLink". The small "‹ Your shops" / "‹ Products" link above an admin heading: muted, 44px tall, one step up. (Step 32's orders page has the same link inline; it can switch to this.)

### PhotoField

`src/features/admin-products/components/photo-field.tsx`. Stories: "Admin/PhotoField" (empty, with photo, uploading, refused, RealPhoto: the real canvas encode in Chromium).

- A labelled group (`role="group"`, "Photo") with its hint. No photo: a 160px dashed tile, a real button "Add a photo" (focus ring, keyboard) that opens a hidden file input (`accept` = AVIF, WebP, JPEG, PNG). A photo: the 160px preview (`object-cover`, `rounded-md`), then "Change photo" (outline) and "Remove photo" (ghost).
- While preparing and uploading: the new photo shows at 50% with a spinner (`motion-safe`), buttons disabled, "Preparing and uploading the photo…" in a `role="status"` line. Problems in a `role="alert"` line in `destructive`; the previous photo stays.

### ProductForm

`src/features/admin-products/components/product-form.tsx`. Stories: "Admin/ProductForm" (create, edit, invalid, slug taken, saving, unavailable).

- Two columns from `lg`: fields (name; price and category side by side from `sm`, each with a one-line hint so the boxes line up; In stock; link name with a live hint of the link), then PhotoField at `w-72`, spanning both rows beside the fields and the buttons. One column below.
- Buttons (`ProductFormActions`: the form's message, Cancel and Save; at the bottom on the right since 14 Dec 2026): they end the form's column, right-aligned, "Add product" / "Save changes" (primary, `lg`) right-most and Cancel (ghost link) to its left; on a phone they come after the photo, full width, Save on top. "Saving…" with a spinner; disabled while a photo uploads. Stories "Edit" and "EditPhone" measure the placement.
- **Form actions pattern:** actions end the form's column, right-aligned, main action right-most; on phones stacked full width, main action on top (`flex-col-reverse sm:flex-row sm:justify-end`, as DialogFooter). The secondary action comes first in the code, so Tab order matches what's seen.
- Category is a Select (through `useController`, "No category" as value `none` mapped to the form's `""`).
- Built only from primitives: Field, Input, Select, Checkbox, Button.

### PhotoLightbox

`src/features/admin-products/components/photo-lightbox.tsx`. Story: "Admin/PhotoLightbox" (keyboard open, Escape and focus return, open state for axe, disabled). Used by PhotoField.

- The photo's thumbnail is a button, "See the photo larger" (`cursor-zoom-in`, a small enlarge mark in a `card` circle in its corner). It opens a `lg` Dialog with just the picture, whole (`object-contain`), up to 768px wide and 70% of the screen's height. Escape, × or a click outside close it; focus returns to the thumbnail. Disabled while a photo is being replaced.
- The thumbnail's picture is decorative (`alt=""`: the button already has a name); the large one carries the alt text and titles the dialog. No `DialogDescription`, so no `aria-describedby`.

### ProductList, ProductListSkeleton, ProductFormSkeleton

`src/features/admin-products/components/product-list.tsx`, `product-skeletons.tsx`. Stories: "Admin/ProductList" (default, just saved, long names, empty), "Admin/ProductSkeletons".

- A bordered card list (`divide-y`, `bg-card`): 56px photo (or a package icon on `muted`), the name as a stretched link (ring round the row via `has-[a:focus-visible]`), category in `muted-foreground` with an outline "Sold out" badge, the price in the display serif, a chevron. Sold-out photos are dimmed like the storefront's. Hover: `bg-accent`; the row just saved: `bg-secondary`, with "Saved “…”." announced above the list.
- Empty: EmptyState in a card ("No products yet", "Add product").
- Skeletons keep the real shapes (four rows; the form's fields and photo tile), one `role="status"` each.

## App shell

The frame around every page, in `src/features/shell/components/` and the route files. Stories under "Shell/".

### StorefrontHeader and StorefrontFooter

```tsx
<StorefrontHeader
  shopName="Kesari Oven"
  shopSlug="kesari-oven"
  cartProducts={products}
  checkoutHref="/store/kesari-oven/checkout"
/>
<StorefrontFooter shopName="Kesari Oven" city="Hubballi" />
```

- **Header** (Server Component): 64px, sticky, solid `background` with a hairline at the bottom. Not translucent with a blur: that's one of the template tells, and a blur repaints on every scroll frame on cheap phones. Left: the app's name in the display serif, a link to the home page, so the way home is on screen on every shop page (a story checks the cart stays on screen at 360px). The shop's name is the `h1` of its first page (ShopIntro), and each page's breadcrumb links back to the shop. Right: ThemeMenu and CartSheet, their 44px targets reaching into the margin so the icons line up with the content edge.
- **Skip link:** the header's first element is `SkipLink` ("Skip to content", to `#main`, `skip-link.tsx`), hidden until focused; while focused it covers the whole bar. Every page's `<main>` has `id="main"` (`MAIN_ID`). The site header uses the same one.
- **StorefrontHeaderSkeleton:** the same bar with the app's name and no cart (the cart needs the shop), for a shop that is still loading.
- **ShopIntro** (`src/features/catalog/components/shop-intro.tsx`; story "Catalog/ShopIntro"): the top of a shop's first page, ShopBreadcrumb ("All shops / Kesari Oven") and the shop's name as the `h1`. **ShopIntroSkeleton** has the same two rows.
- **Footer** (Server Component): shop name · city and "Made with OneGlitch" (the app's name from `site`). Stacked on phones, two columns from 640px. No demo notice: nothing a shopper sees calls the app, a shop or its data a demo, made up or test mode (11 Dec 2026; DECISIONS).

### SiteHeader

The landing and legal pages' header (`site-header.tsx`, Server Component, `width="wide"`, 80px, not sticky): the app's name in the display serif (home), a "Main" nav with Shops, How it works and For shop owners (links to the landing page's sections, from `features/landing/sections.ts`; hidden below 768px, where there's no room), ThemeMenu, and "Owner sign in" as an outline button (the sign-in page). Every link is at least 44px tall.

### SiteFooter

The landing and legal pages' footer (`site-footer.tsx`, Server Component, `width="wide"`): the app's name, "Online stores for small shops in India." and the support email; three link groups, each a `<nav>` named by its own heading ("For shoppers", "For shop owners", "Legal"); then a hairline, "© OneGlitch" (no year, so it never goes out of date) and `ThemeToggle variant="icons"`. Two columns on phones with the name above them; five from 768px (the name takes two). Links are underlined (they sit in a block of plain text) and 44px tall. "Add your shop" is `mailtoHref(email, "Add my shop to OneGlitch")` (`src/lib/mailto.ts`): the email opens already saying what it's about. The legal links come from `LEGAL_PAGES` (`features/legal/pages.ts`), the same list the routes and sitemap use.

### Not found, error and loading

| State | File | What it shows |
|---|---|---|
| Not found | `src/app/[locale]/not-found.tsx` (notFound() in the app), `src/app/global-not-found.tsx` (URLs no route matches), both through `NotFoundView` | EmptyState with an `h1` ("We couldn’t find that page") and a way home; no shop header (the shop may be what's missing) |
| Error in a page | `src/app/[locale]/error.tsx`, `src/app/[locale]/(storefront)/store/[shop]/error.tsx` | `ErrorView`: what went wrong, "Try again" (Next.js `retry()`), a way home. The shop's version sits inside the shop frame, so the header and cart stay |
| Error in the root layout | `src/app/global-error.tsx` | The same view in its own `<html>` with the CSS, fonts and theme |
| Loading | `src/app/[locale]/(storefront)/store/[shop]/loading.tsx` | ShopIntroSkeleton (the breadcrumb row and the heading, in grey) and ProductGridSkeleton, inside the shop frame |
| Loading a product | `src/app/[locale]/(storefront)/store/[shop]/p/[product]/loading.tsx` | ProductDetailSkeleton, inside the shop frame. Without its own file the shop's grid skeleton would show, the wrong shape |
| Loading the checkout | `src/app/[locale]/(storefront)/store/[shop]/checkout/loading.tsx` | BreadcrumbSkeleton, the "Checkout" heading and CheckoutSkeleton, the same as the page's own Suspense fallback and what Checkout shows before the saved cart is read |

- Words: say what happened in plain English, then the one thing to do. "This shop didn’t load. Your cart is safe." Never the technical message: in production Next.js hides server errors' messages anyway, and `useLogError` logs only the error's `digest` (an id that matches the server log), never its text.
- Typographic apostrophes (’) in headings and buttons, so the not-found and error pages match.

### OfflineView

`src/features/pwa/components/offline-view.tsx` (Server Component) and `reload-button.tsx` (the only Client Component). Story: "PWA/OfflineView" (Phone, PhoneDark; 375px). The offline page's body (`/offline`), which the service worker shows at a failed page's own URL (Step 38).

- Same family as `NotFoundView` and `ErrorView`: `EmptyState` with an `h1` and the `WifiOff` icon, centred in a `Container` `main`; then a short list (an icon and one sentence each, `text-sm text-body`, icons `text-muted-foreground`, decorative) of what still works and what needs a connection: the cart is safe on this device; shop pages opened before still open; checkout, payment and order tracking need a connection.
- Actions: `ReloadButton` ("Try again", primary, `RotateCw`: a full reload of the URL in the address bar, the page the shopper wanted) and a ghost link home.
- Holds nothing personal or per-shop: one saved copy answers every failed page. Words in the `Offline` group of `en.json`.
- Writing rule it follows: say what's wrong in plain words, then what still works, then the one thing to do. No "error", no blame.

## Landing page

`src/features/landing/components/`, stories under "Landing/". The sections in page order (DECISIONS 2026-12-13 "Landing page"); every page-wide section uses `Container width="wide"`.

### Hero and OrderSlip

- **Hero** (Server Component): the headline in `text-display-hero` (`text-balance`), the intro in `text-lg`/`text-xl` `body`, two large buttons ("Visit Kesari Oven", primary; "See all shops", outline), and "Run a shop on OneGlitch? Sign in to your order board." in `text-sm`. The slip sits beside the words from 1024px (7/5 columns), under them below. No browser JavaScript: the slip's animation is pure CSS and plays once (the replay link was removed on 14 Dec 2026).
- **OrderSlip**: the page's one orchestrated motion (the `animate-slip-rise`, `-write`, `-appear`, `-stamp`, `-fill-x` tokens; timings in the file's header). A bill-book slip on `card` with `shadow-overlay`, tilted 1°, its top edge torn (`edge-perforated`, in the page's colour so it works in both themes); a real table of the sample order; a double-ruled PAID stamp in `brand` (all capitals because real stamps are); a five-step track filled to Packed. A `<figure>` named by its caption; the stamp and track are `aria-hidden` (the caption says the same). Its numbers come from `sample-order.ts` and are worked out, not typed. With "reduce motion" on it shows finished at once.

### SectionHeading

A section's `h2` in `text-display-section` with a short note (`text-lg body`, `max-w-md`) beside it from 768px, sharing a baseline; under it on phones. Its id names the section (`aria-labelledby`), so the landmarks read "Shops open now", "How an order travels"…

### OrderJourney

"How an order travels": a real `<ol>` of four steps (one column, two from 640px, four from 1024px), numbered because it is a sequence. Each step: an ink rule, the number in the display serif (`aria-hidden`; the list already says "1 of 4"), a title, a sentence, and a small `aria-hidden` picture of the app on `card` (a product with its price, the total and a Pay pill, a new order with its badge, the order page out for delivery). The pictures hold no buttons or links.

### OwnersSection and TryBoard

- **The night band:** `data-theme="dark"` on the section makes the dark tokens apply inside it, so it uses ordinary semantic classes (`bg-card`, `text-body`, `border`), no colours of its own, and the contrast test covers its pairs; hairlines above and below keep it apart from a dark page. This only works because every class and base rule reads the semantic variables (`--border`, `--ring`), never Tailwind's `--color-*` copies, which are fixed once on `:root` (globals.css explains; the review of this batch caught light hairlines and a 2.5:1 focus ring in the band). Its story checks the band's border and focus-ring colours. Title, intro, three points with a `font-medium` lead, "Open the order board" (primary, the sign-in page).
- **TryBoard** (client): a sample board on `popover` with the real board's badges and move words; the visitor moves the first order ("Accept order" → … → "Start again"). The badge is re-keyed on each move so `animate-bump` plays once; a `role="status"` line says what changed. A table from 640px, a list of three below (nothing scrolls sideways). State in the browser only.

### Closing

The last word for shop owners: "Let your regulars order from home." in `text-display-hero` (7 columns), and beside it the text and two large buttons: "Contact us to add your shop" (an email with the subject filled in) and "Visit a shop first".

## Legal pages

### LegalPageView

`src/features/legal/components/legal-page.tsx`, story "Legal/LegalPageView" (one per page). One layout for the four pages (DECISIONS 2026-12-13 "Legal pages"):

- **The list of pages:** a `<nav>` named "Legal pages" (not "Legal", the footer group's name: two landmarks with one name can't be told apart); pills with a border on phones (wrapping), a plain column from 1024px that stays in view (`sticky`). The current page is marked with `aria-current="page"` and styled from that attribute (`brand-soft`), so the look can't disagree with what a screen reader hears.
- **The page:** the title in `text-display-section`, "Last updated …" in `muted-foreground`, an "In short" box on `card` (the two lines most people need), then sections: `h2` in `text-display-md`, paragraphs and lists in `text-lg` with `leading-relaxed`, about 70 characters wide (`max-w-2xl`). The support email is always a `mailto:` link.
- **Words:** `Legal.pages.<page>` in `en.json` (title, description, summary, sections of paragraphs and lists, list items with an optional bold lead), checked by `parseLegalPage` (Zod), which fills `{name}` and `{email}` from `src/config/site.ts`. The footer's legal links use the same titles.

## Emails

Emails can't use the app's CSS: email apps strip `<style>` blocks and ignore CSS variables, and Gmail ignores web fonts. So emails are hand-written HTML (DECISIONS 2026-12-11) built from the same tokens, resolved to hex.

**Shared parts** (since 24 Dec 2026): `supabase/functions/_shared/email/email-parts.ts` holds the pieces both emails use: `EMAIL_COLOURS` (the light theme's tokens as hex, kept equal by a test), the document shell, the serif heading, the `brand-soft` amount box, the lines table, the ink button, the footer, `esc` (escaping) and `istDateTime`. Both emails have the same order of blocks: shop and city, heading, intro, amount box (Paid / Refunded), reference and payment id, "Your order" lines with the total, what happens next, button, "Sent by …". Light only (`color-scheme: light`), like every email. When the receipt moved onto these parts its HTML and text were compared byte for byte before and after.

### Receipt

`supabase/functions/_shared/email/receipt-email.ts` (`receiptEmail`: subject, HTML, text; until 24 Dec 2026 in `supabase/functions/razorpay-webhook/`), sent through the email outbox. Story: "Emails/Receipt" (Default, LongOrder), the HTML in a frame. Seen at phone width (11 Dec 2026).

- One centred card (up to 560px, 18px corners, `card` on `background`, a `border` hairline), as the payment-done screen.
- From the top: "Kesari Oven · Hubballi" (`muted-foreground`, 13px); "Payment received" in the serif (34px); thanks by name (`body`, 16px); a `brand-soft` panel with "Paid", the amount (serif, 32px) and the time in IST, in `brand-soft-foreground`; the order reference and the payment id; "Your order": each line with "2 × ₹40" under its name and the line total on the right, then "Total paid" over a `foreground` rule; "Delivering to" (address line breaks kept) and "What happens next"; a "Track your order" button (12 Dec 2026: ink fill, paper text, fully rounded, like the app's primary button; a link to `site.url` + the receipt's `orderPath`; also a line in the text version; left out when the receipt has no path); "Sent by OneGlitch for Kesari Oven, Hubballi" in the footer (no demo note: a test checks the email never says demo, made up or test mode).
- Rules: tables for layout (`role="presentation"`), inline styles only, hex colours from `EMAIL_COLOURS` (a test keeps them equal to the light tokens), `Instrument Serif` / `Geist` with Georgia and system fallbacks, `color-scheme: light`, a hidden preheader ("₹125.50 paid to Kesari Oven. Order 0B7C2F4E."), every typed value escaped, a plain-text version with the same facts.

### Refund

`supabase/functions/_shared/email/refund-email.ts` (`refundEmail`), sent through the email outbox when a shop cancels a paid order, or when a payment lands on a checkout that was already replaced. Story: "Emails/Refund" (Default, LongOrder, ReplacedCheckout). Seen at 375px (24 Dec 2026), light only like the receipt.

- Subject "Refund from <shop>: <amount> refunded"; heading "Refund issued"; the intro by `reason`: a cancel ("<name>, <shop> cancelled your order and refunded <amount> to the account or card you paid with.") or a replaced checkout ("a payment of <amount> reached <shop> for an earlier checkout that had already been replaced by a newer one. It wasn't needed, so it has been refunded…"; no reason reads as a cancel).
- The amount box labelled "Refunded" with the time in IST; the order reference and payment id; the lines and "Total refunded"; "When you'll see it: Refunds usually reach your account within 5–7 working days. It can take longer, depending on your bank and how you paid." (no promised day); a line to write to the support address with the order reference; a "See your order" button; "Sent by OneGlitch for <shop>, <city>."; a plain-text version; every typed value escaped.

## Brand

### App icons

The PWA's icons (Step 38): the `--brand` background with a `--brand-foreground` glyph (Lucide's `Store`, the storefront's shop icon), colours read from `tokens.css` by `scripts/make-pwa-icons.mts` (run `node scripts/make-pwa-icons.mts`; shapes only, no fonts, so it gives the same PNGs on any machine). Shapes in `src/features/pwa/app-icon.ts`: "any" icons (192 and 512 px) a rounded square (radius 22%); the maskable 512 px full bleed with the glyph at 50% (inside the 40% safe circle, so Android can crop it to any shape); the Apple icon 180 px full bleed and opaque (iOS rounds the corners itself and shows transparency as black). `theme-color` is the theme's `--background` (light #f6f1e9, dark #17130f by `prefers-color-scheme`). No logo exists yet: when it arrives, change the glyph in `app-icon.ts` and run the script (the favicon is still Next.js's default).

## Storybook

Every component that draws something gets a story, or is shown in the story of the one it belongs to: its documentation page, its accessibility check and its test. The published copy: https://thela-storybook.vercel.app/.

```
npm run storybook          # http://localhost:6006
npm run build-storybook    # static site in storybook-static/
```

- **Config:** `.storybook/main.ts` (framework, addons, Tailwind's Vite plugin) and `.storybook/preview.tsx` (global CSS, fonts on `<html>`, the Theme menu, accessibility settings). Stories use the app's real `globals.css` and `tokens.css`, so they look exactly like the app.
- **Where stories live:** next to the component, `theme-toggle.stories.tsx` beside `theme-toggle.tsx`, in the CSF factories format:

  ```tsx
  const meta = preview.meta({ component: ThemeToggleView, tags: ["autodocs"] });
  export const Dark = meta.story({ args: { value: "dark" } });
  ```

- **Themes:** the toolbar's **Theme** menu sets `data-theme` on the story's `<html>`, like the app's `ThemeProvider`. Check every story in both themes.
- **Token pages:** "Design system/Tokens" has a **Colours** page (swatch, name, light and dark values) and a **Type** page (each size with a sample). Both are built from `tokens.css` itself through `src/styles/token-catalogue.ts`, the same parser the contrast test uses, so they always match the real file.
- **Accessibility:** the Accessibility panel runs axe on each story, and every story is also a test (`npm run test:storybook`, CI, or "Run tests" in Storybook's sidebar): it renders in real Chromium and fails on any axe violation (`a11y: { test: "error" }`), colour contrast included. Story tests run in the light theme; dark-theme contrast is covered by the token contrast test. On whole pages, the e2e tests (`tests/e2e/a11y.spec.ts`, Step 34d) run axe on every main page and on the open quick view and cart sheet, in **both themes** and at phone, tablet and laptop widths (no violations, 12 Dec 2026).
- **A new component's styles missing in `npm run storybook`?** The dev server's Tailwind scan doesn't pick up files created after it started (seen twice, 6 and 7 Dec 2026), so their new classes make no CSS. Re-save `src/app/globals.css` (or `touch` it) and reload: Tailwind rescans. The static build and story tests aren't affected.
- **Components that need app context** (a provider, the router, a store) get a props-only view for stories. Example: `ThemeToggleView` takes `value` and `onChange`; `ThemeToggle` connects it to `next-themes`. Stories show every state with controls, and actions appear in the Actions panel.
