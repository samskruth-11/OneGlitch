"use client";

// ShopSearch: search and filters on the shop's own page (and each category
// page), with no jump to another page (since 14 Dec 2026).
//
// What happens, in order:
//   1. The server renders the page as before: the shelves are `children`,
//      the category row is `nav`. It also hands over every product's card,
//      ready-made (`cards`, by slug), and the few fields search reads
//      (`products`). The page stays static HTML from the cache.
//   2. After the first commit (an effect), a shared link's search
//      (?q=pav&available=1) is read from the address bar. The first render
//      is always the empty search, so the HTML is the same for everyone, and
//      a soft navigation can't show the previous page's search for a frame;
//      the page then switches to the link's results.
//   3. Typing or a filter changes the state, and the results are worked out
//      in the browser straight away (searchProducts, pure). The shelves stay
//      in the page, hidden, so clearing the search brings them back at once.
//   4. The address bar gets the search with history.replaceState: no
//      navigation, no server request, no new history entry (Back leaves the
//      page, as people expect); Next.js keeps its router in step. Typing is
//      written after a pause (TYPING_PAUSE_MS), or at once when focus leaves
//      the field; a filter or a clear at once. The status message ("4
//      products") follows a pause too, so a screen reader hears the count
//      once, not after every letter.
// What can go wrong: Safari refuses more than 100 replaceState calls in 10
// seconds; the pause keeps typing far below that. Leaving the page with
// focus still in the field (a keyboard shortcut for Back) drops the last
// 300 ms of typing from the address. Without JavaScript the field does
// nothing (the shelves are all there); DECISIONS has the trade-off.
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/cn";
import type { FilterableProduct } from "../filters";
import {
  EMPTY_SEARCH,
  isSearching,
  searchFromQuery,
  searchProducts,
  searchQuery,
  type SearchState,
} from "../search";
import { productGridClasses } from "./product-grid-skeleton";
import { SearchField } from "./search-field";
import { SearchFilters } from "./search-filters";

/** How long typing must pause before the address bar and status update. */
export const TYPING_PAUSE_MS = 300;

export type ShopSearchProps = {
  /** In shelf order; only the fields search reads. */
  products: FilterableProduct[];
  /** Each product's card, by slug, drawn by the server. */
  cards: Record<string, ReactNode>;
  /** The page's category; null on the shop's first page. */
  category: { slug: string; name: string } | null;
  /** The category row, under the search bar. */
  nav?: ReactNode;
  /** The page's usual content, shown while nothing is searched. */
  children: ReactNode;
};

export function ShopSearch({
  products,
  cards,
  category,
  nav,
  children,
}: ShopSearchProps) {
  const t = useTranslations("Search");
  const fieldId = `${useId()}-q`;
  const [state, setState] = useState<SearchState>(EMPTY_SEARCH);
  const [announcement, setAnnouncement] = useState("");
  const writeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const categorySlug = category?.slug ?? null;
  const matches = searchProducts(products, state, categorySlug);
  const searching = isSearching(state);

  // Step 2: a shared link's search, read after the first commit.
  // Never during render: in a soft navigation the first render still sees
  // the previous page's address; Next.js writes the new one while
  // committing (useInsertionEffect), so it's there by the time this runs.
  // It runs again each time Next.js shows this page after keeping it
  // hidden (React's <Activity> stops a hidden page's effects and starts
  // them again; its state is kept). The address decides then too, also
  // when it holds no search: a kept page came back under the clean shop
  // link still filtered by what was typed before.
  // EMPTY_SEARCH is one shared object, so on a first visit with no
  // search this sets the state it already has and nothing re-renders.
  useEffect(() => {
    const fromLink = searchFromQuery(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the address exists only in the browser, after commit
    setState(isSearching(fromLink) ? fromLink : EMPTY_SEARCH);
  }, []);

  // Step 4's status message: once per pause, not per letter.
  useEffect(() => {
    const timer = setTimeout(() => {
      const count = searchProducts(products, state, categorySlug).length;
      setAnnouncement(isSearching(state) ? t("count", { count }) : "");
    }, TYPING_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [state, products, categorySlug, t]);

  useEffect(() => () => clearTimeout(writeTimer.current), []);

  /** Puts the search in the address bar now (no navigation, no new entry). */
  function writeAddress(next: SearchState) {
    clearTimeout(writeTimer.current);
    const { pathname, search, hash } = window.location;
    const query = searchQuery(next);
    if (query !== search) {
      window.history.replaceState(null, "", pathname + query + hash);
    }
  }

  // Typing writes the address after a pause (Safari's replaceState limit);
  // a filter, a clear or focus leaving the field writes it at once, so a
  // tap on a result straight after typing still leaves the search in
  // the history entry the shopper comes Back to.
  function update(change: Partial<SearchState>) {
    const next = { ...state, ...change };
    setState(next);
    if ("text" in change) {
      clearTimeout(writeTimer.current);
      writeTimer.current = setTimeout(
        () => writeAddress(next),
        TYPING_PAUSE_MS,
      );
    } else {
      writeAddress(next);
    }
  }

  function clearAll() {
    setState(EMPTY_SEARCH);
    writeAddress(EMPTY_SEARCH);
    document.getElementById(fieldId)?.focus();
  }

  function onSubmit(event: FormEvent) {
    // Results are already on screen. On a phone, the keyboard's "Search"
    // key closes the keyboard so they can be seen; elsewhere focus stays.
    event.preventDefault();
    if (window.matchMedia("(pointer: coarse)").matches) {
      document.getElementById(fieldId)?.blur();
    }
  }

  return (
    <>
      <form role="search" onSubmit={onSubmit} className="mt-4 flex gap-2">
        <SearchField
          id={fieldId}
          label={
            category
              ? t("fieldLabelCategory", { category: category.name })
              : t("fieldLabel")
          }
          clearLabel={t("clearSearch")}
          value={state.text}
          onValueChange={(text) => update({ text })}
          onBlur={() => writeAddress(state)}
          className="min-w-0 flex-1"
        />
        <SearchFilters
          available={state.available}
          sort={state.sort}
          resultCount={matches.length}
          onChange={update}
        />
      </form>
      {nav}
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <div hidden={searching}>{children}</div>
      {searching &&
        (matches.length > 0 ? (
          <>
            {/* Read once, by the status message above, after the pause. */}
            <p aria-hidden className="mt-6 text-sm text-muted-foreground">
              {t("count", { count: matches.length })}
            </p>
            <ul role="list" className={cn(productGridClasses, "mt-4")}>
              {matches.map((product) => (
                <li key={product.slug}>{cards[product.slug]}</li>
              ))}
            </ul>
          </>
        ) : (
          <EmptyState
            className="mt-6"
            icon={<SearchX />}
            title={t("noMatchTitle")}
            description={t("noMatchDescription")}
            action={
              <Button variant="outline" onClick={clearAll}>
                {t("clearAll")}
              </Button>
            }
          />
        ))}
    </>
  );
}
