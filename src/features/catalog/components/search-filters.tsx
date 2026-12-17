"use client";

// SearchFilters: the "Filters" button beside the shop's search bar, and the
// sheet it opens (sort, in stock only). Props only; ShopSearch owns the
// state. Words from the `Search` messages group.
//
// - Filters apply as you choose them: the products behind the sheet update
//   at once, and the main button says how many there are now ("Show 4
//   products"); pressing it just closes the sheet. So nothing is lost if
//   the sheet is closed with Escape or a tap outside.
// - The button shows how many filters are on as a brand badge, with hidden
//   words after the number, so screen readers hear "Filters 2 filters on"
//   (the number alone would be meaningless). The visible text stays the
//   start of the name, so voice control ("click Filters") finds it.
// - A bottom sheet: the thumb's side on phones. From 640px it's centred and
//   512px wide at most, so a desktop doesn't get a strip across the screen.
// - Sheet does the rest (Radix Dialog): focus moves in and stays in, Escape
//   closes, focus returns to the Filters button.
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Select } from "@/components/ui/select";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/cn";
import { type Sort, SORTS } from "../filters";
import { activeFilterCount, type SearchState } from "../search";

type FilterValues = Pick<SearchState, "available" | "sort">;

type SearchFiltersProps = FilterValues & {
  /** How many products match now: the "Show …" button's number. */
  resultCount: number;
  onChange: (change: Partial<FilterValues>) => void;
  className?: string;
};

const SORT_LABELS = {
  shelf: "sortShelf",
  "price-asc": "sortPriceAsc",
  "price-desc": "sortPriceDesc",
} as const satisfies Record<Sort, string>;

const isSort = (value: string): value is Sort =>
  (SORTS as readonly string[]).includes(value);

export function SearchFilters({
  available,
  sort,
  resultCount,
  onChange,
  className,
}: SearchFiltersProps) {
  const t = useTranslations("Search");
  const count = activeFilterCount({ text: "", available, sort });
  // The sheet's status speaks only after a choice made in it.
  const [changed, setChanged] = useState(false);
  const choose = (change: Partial<FilterValues>) => {
    setChanged(true);
    onChange(change);
  };

  return (
    <Sheet onOpenChange={(open) => !open && setChanged(false)}>
      <SheetTrigger asChild>
        <Button variant="outline" size="lg" className={cn("px-4", className)}>
          <SlidersHorizontal aria-hidden />
          {t("filters")}
          {count > 0 && (
            <Badge variant="brand">
              {count}
              <span className="sr-only">{t("filtersOn", { count })}</span>
            </Badge>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent side="bottom" className="sm:mx-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{t("filters")}</SheetTitle>
          <SheetDescription>{t("filtersDescription")}</SheetDescription>
        </SheetHeader>
        {/* While the sheet is open, Radix hides the page behind it from
            screen readers, page's status message included; this one says
            the new count after each choice. It's empty on opening: a
            status region is read when it changes, not when it appears. */}
        <p role="status" className="sr-only">
          {changed ? t("count", { count: resultCount }) : ""}
        </p>
        <Field id="search-sort" label={t("sortLabel")}>
          <Select
            value={sort}
            onValueChange={(value) => {
              if (isSort(value)) choose({ sort: value });
            }}
            options={SORTS.map((value) => ({
              value,
              label: t(SORT_LABELS[value]),
            }))}
          />
        </Field>
        <Checkbox
          id="search-available"
          label={t("availableLabel")}
          checked={available}
          onChange={(event) => choose({ available: event.target.checked })}
        />
        <SheetFooter className="mt-2 sm:flex-row-reverse">
          <SheetClose asChild>
            <Button size="lg" className="sm:flex-1">
              {t("show", { count: resultCount })}
            </Button>
          </SheetClose>
          {count > 0 && (
            <Button
              variant="ghost"
              size="lg"
              onClick={() => choose({ available: false, sort: "shelf" })}
            >
              {t("clear")}
            </Button>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
