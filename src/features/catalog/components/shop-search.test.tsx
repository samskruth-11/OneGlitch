import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Activity, useInsertionEffect } from "react";
import { act, fireEvent, screen, within } from "@testing-library/react";
import { renderWithIntl } from "@/features/i18n/test-utils";
import {
  SEARCH_CARDS,
  SEARCH_PRODUCTS,
  SEARCH_SHELVES,
} from "./search-fixtures";
import { ShopSearch, TYPING_PAUSE_MS } from "./shop-search";

const PAGE = "/store/kesari-oven";

function renderSearch(category: { slug: string; name: string } | null = null) {
  renderWithIntl(
    <ShopSearch
      products={SEARCH_PRODUCTS}
      cards={SEARCH_CARDS}
      category={category}
    >
      {SEARCH_SHELVES}
    </ShopSearch>,
  );
}

const type = (text: string) =>
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: text } });

/** The names of the result cards, in order. */
const results = () =>
  within(screen.getByRole("list"))
    .getAllByRole("heading", { level: 2 })
    .map((h) => h.textContent);

describe("ShopSearch", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.history.replaceState(null, "", PAGE);
  });
  afterEach(() => vi.useRealTimers());

  it("shows the page's shelves until something is searched", () => {
    renderSearch();
    expect(screen.getByRole("search")).toBeInTheDocument();
    expect(screen.getByTestId("shelves")).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("filters on the same page as you type, shelves hidden", () => {
    renderSearch();
    type("pav");
    expect(screen.getByTestId("shelves")).not.toBeVisible();
    expect(results()).toEqual(["Ladi pav", "Pav bhaji bun"]);
  });

  it("after a pause, writes the address bar once and announces the count", () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    renderSearch();
    type("p");
    type("pa");
    type("pav");
    act(() => vi.advanceTimersByTime(TYPING_PAUSE_MS - 1));
    expect(replaceState).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("");
    act(() => vi.advanceTimersByTime(1));
    expect(replaceState).toHaveBeenCalledOnce();
    expect(window.location.pathname + window.location.search).toBe(
      `${PAGE}?q=pav`,
    );
    expect(screen.getByRole("status")).toHaveTextContent("2 products");
    replaceState.mockRestore();
  });

  it("opens a shared link's search", () => {
    window.history.replaceState(null, "", `${PAGE}?q=bread&available=1`);
    renderSearch();
    expect(screen.getByRole("searchbox")).toHaveValue("bread");
    // Milk bread is the only bread, and it's sold out.
    expect(
      screen.getByRole("heading", { name: "No products match" }),
    ).toBeInTheDocument();
  });

  it("clears everything from the empty state and puts the cursor back", () => {
    renderSearch();
    type("zzzz");
    fireEvent.click(
      screen.getByRole("button", { name: "Clear search and filters" }),
    );
    expect(screen.getByTestId("shelves")).toBeVisible();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    expect(screen.getByRole("searchbox")).toHaveFocus();
    act(() => vi.advanceTimersByTime(TYPING_PAUSE_MS));
    expect(window.location.search).toBe("");
  });

  it("searches only the page's category, and says so in the field", () => {
    renderSearch({ slug: "breads", name: "Breads" });
    expect(
      screen.getByRole("searchbox", { name: "Search Breads" }),
    ).toBeInTheDocument();
    type("p");
    // "Plum cake" has a p too, but it's a cake.
    expect(results()).toEqual(["Ladi pav", "Pav bhaji bun"]);
  });

  it("writes the address at once when focus leaves the field, so a quick tap on a result keeps the search", () => {
    renderSearch();
    type("pav");
    fireEvent.blur(screen.getByRole("searchbox"));
    expect(window.location.search).toBe("?q=pav");
  });

  it("writes the address at once for a filter, which isn't typed", () => {
    renderSearch();
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "In stock only" }));
    expect(window.location.search).toBe("?available=1");
  });

  it("never shows the previous page's search after a soft navigation", () => {
    // Coming from the shop page with "pav" typed: during the new page's
    // first render the address bar still says ?q=pav; Next.js writes the
    // new address while committing (useInsertionEffect), as NewAddress does.
    window.history.replaceState(null, "", `${PAGE}?q=pav`);
    function NewAddress() {
      useInsertionEffect(() => {
        window.history.replaceState(null, "", `${PAGE}/c/breads`);
      }, []);
      return null;
    }
    const drawn: string[] = [];
    function SpyCard({ slug }: { slug: string }) {
      drawn.push(slug);
      return null;
    }
    const cards = Object.fromEntries(
      SEARCH_PRODUCTS.map((p) => [
        p.slug,
        <SpyCard key={p.slug} slug={p.slug} />,
      ]),
    );

    renderWithIntl(
      <>
        <NewAddress />
        <ShopSearch
          products={SEARCH_PRODUCTS}
          cards={cards}
          category={{ slug: "breads", name: "Breads" }}
        >
          {SEARCH_SHELVES}
        </ShopSearch>
      </>,
    );
    expect(screen.getByRole("searchbox")).toHaveValue("");
    // Not even for one frame: no result card was ever drawn.
    expect(drawn).toEqual([]);
  });

  // What used to happen, seen on the live
  // site: search "pav", open a category, tap the shop's name. Next.js had
  // kept the shop page (React's <Activity>) with "pav" still in its state
  // and showed it again under the clean address /store/kesari-oven: one
  // product on what the address says is the whole shop.
  describe("when Next.js shows a kept page again", () => {
    function KeptPage({ shown }: { shown: boolean }) {
      return (
        <Activity mode={shown ? "visible" : "hidden"}>
          <ShopSearch
            products={SEARCH_PRODUCTS}
            cards={SEARCH_CARDS}
            category={null}
          >
            {SEARCH_SHELVES}
          </ShopSearch>
        </Activity>
      );
    }

    it("drops the search it was left with when the address has none", () => {
      const { rerender } = renderWithIntl(<KeptPage shown />);
      type("pav");
      expect(results()).toEqual(["Ladi pav", "Pav bhaji bun"]);

      rerender(<KeptPage shown={false} />);
      window.history.replaceState(null, "", PAGE);
      rerender(<KeptPage shown />);

      expect(screen.getByRole("searchbox")).toHaveValue("");
      expect(screen.getByTestId("shelves")).toBeVisible();
    });

    it("takes the search the address has (Back to a searched page)", () => {
      const { rerender } = renderWithIntl(<KeptPage shown />);
      type("pav");

      rerender(<KeptPage shown={false} />);
      window.history.replaceState(null, "", `${PAGE}?q=bread`);
      rerender(<KeptPage shown />);

      expect(screen.getByRole("searchbox")).toHaveValue("bread");
    });
  });

  it("doesn't leave the page on the Search key, and closes a phone's keyboard", () => {
    // jsdom has no matchMedia: a touch screen, as on a phone.
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    renderSearch();
    type("pav");
    screen.getByRole("searchbox").focus();
    expect(fireEvent.submit(screen.getByRole("search"))).toBe(false);
    expect(screen.getByRole("searchbox")).not.toHaveFocus();
    vi.unstubAllGlobals();
  });
});
