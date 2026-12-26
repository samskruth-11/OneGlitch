// OrderSummary: what this order is, beside the checkout form. Each line
// that will be ordered (name, quantity, line total), the lines left out
// (sold out today, no longer sold) and the total.
//
// Built from cartView, the same join of the cart and today's catalogue the
// cart sheet uses, so the two always agree, and the lines it lists are
// exactly the ones the order sends (orderableLines). The total is for
// display: the server prices the order itself (place_order).
//
// No photos: the shopper has just seen them in the cart, and on a phone a
// short list keeps the form close. No "use client": it renders wherever
// it's placed (today inside the checkout's Client Component).
import { useTranslations } from "next-intl";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Price } from "@/features/catalog/components/price";
import type { CartView } from "@/features/cart/cart-view";
import { cn } from "@/lib/cn";

type OrderSummaryProps = { view: CartView; className?: string };

export function OrderSummary({ view, className }: OrderSummaryProps) {
  const t = useTranslations("Checkout");
  const leftOut = view.lines.filter((line) => line.status !== "available");

  return (
    <Card className={cn("gap-3", className)}>
      <CardHeader>
        <CardTitle as="h2">{t("summaryTitle")}</CardTitle>
        <CardDescription>
          {t("itemCount", { count: view.orderableCount })}
        </CardDescription>
      </CardHeader>

      <ul role="list" className="divide-y">
        {view.lines.map(
          (line) =>
            line.status === "available" && (
              <li
                key={line.productId}
                className="flex items-baseline justify-between gap-3 py-2.5"
              >
                <span className="min-w-0 text-base">
                  {line.product.name}{" "}
                  <span className="whitespace-nowrap text-muted-foreground">
                    {t("lineQuantity", { count: line.quantity })}
                  </span>
                </span>
                <Price paise={line.totalPaise} className="shrink-0" />
              </li>
            ),
        )}
      </ul>

      {leftOut.length > 0 && (
        <div className="rounded-md bg-muted px-4 py-3 text-sm">
          <h3 className="font-medium text-foreground">{t("leftOutTitle")}</h3>
          <ul role="list" className="mt-1 text-body">
            {leftOut.map((line) => (
              <li key={line.productId}>
                {line.status === "soldOut"
                  ? t("leftOutSoldOut", { name: line.product.name })
                  : t("leftOutRemoved")}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-muted-foreground">{t("leftOutNote")}</p>
        </div>
      )}

      <div className="flex items-baseline justify-between border-t pt-3">
        <span className="text-base font-medium">{t("total")}</span>
        <Price paise={view.subtotalPaise} size="md" />
      </div>
    </Card>
  );
}
