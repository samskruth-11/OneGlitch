// ProductList: a shop's products in the admin, one row each: photo, name,
// category, "Sold out" when it is, price. The name is the row's link to
// its edit page, stretched over the whole row (the ProductCard pattern),
// so the row is one big target but a screen reader hears just the name.
//
// After a save the page passes `savedSlug`: that row is marked and a
// "Saved …" line is announced (role="status"). No products → an empty
// state whose one action is "Add product".
//
// Presentational and server-safe: no state, no effects. The page builds
// the rows (toListItems) and the links.
import Image from "next/image";
import { Check, ChevronRight, Package } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Price } from "@/features/catalog/components/price";
import { Link } from "@/features/i18n/navigation";
import { cn } from "@/lib/cn";
import type { ProductListItem } from "../admin-product";

type ProductListProps = {
  items: ProductListItem[];
  /** The link to each row's edit page. */
  editHref: (item: ProductListItem) => string;
  newHref: string;
  /** The slug just saved (?saved=), to mark its row. */
  savedSlug?: string | null;
  className?: string;
};

export function ProductList({
  items,
  editHref,
  newHref,
  savedSlug,
  className,
}: ProductListProps) {
  const t = useTranslations("AdminProducts.list");

  if (items.length === 0) {
    return (
      <EmptyState
        className={cn("rounded-lg border bg-card", className)}
        icon={<Package />}
        title={t("emptyTitle")}
        description={t("emptyDescription")}
        action={
          <Button asChild>
            <Link href={newHref}>{t("add")}</Link>
          </Button>
        }
      />
    );
  }

  const saved = items.find((item) => item.slug === savedSlug);
  const soldOut = items.filter((item) => !item.inStock).length;

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-muted-foreground">
          {t("summary", { total: items.length, soldOut })}
        </p>
        <p role="status" className="flex items-center gap-1.5 text-sm">
          {saved && (
            <>
              <Check aria-hidden className="size-4 text-primary" />
              {t("saved", { name: saved.name })}
            </>
          )}
        </p>
      </div>
      <ul className="divide-y overflow-hidden rounded-lg border bg-card">
        {items.map((item) => (
          <li
            key={item.id}
            className={cn(
              "relative flex items-center gap-4 px-4 py-3",
              "transition-colors duration-(--duration-fast) ease-standard hover:bg-accent",
              // The stretched link's focus ring, around the whole row.
              "has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring",
              item.slug === savedSlug && "bg-secondary",
            )}
          >
            <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-muted-foreground">
              {item.imageSrc ? (
                <Image
                  src={item.imageSrc}
                  alt=""
                  fill
                  sizes="56px"
                  className={cn(
                    "object-cover",
                    !item.inStock && "opacity-55 grayscale-70",
                  )}
                />
              ) : (
                <Package aria-hidden className="size-6" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-medium">
                <Link
                  href={editHref(item)}
                  className="after:absolute after:inset-0 focus-visible:outline-none"
                >
                  {item.name}
                </Link>
              </p>
              <div className="mt-0.5 flex min-w-0 items-center gap-2">
                <span className="truncate text-sm text-muted-foreground">
                  {item.categoryName ?? t("noCategory")}
                </span>
                {!item.inStock && (
                  <Badge variant="outline" className="shrink-0">
                    {t("soldOut")}
                  </Badge>
                )}
              </div>
            </div>
            <Price paise={item.pricePaise} />
            <ChevronRight
              aria-hidden
              className="size-5 shrink-0 text-muted-foreground"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
