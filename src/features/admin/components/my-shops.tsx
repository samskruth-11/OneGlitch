// MyShops: the admin home's list of the shops the signed-in user runs, each
// a card with its name, the user's role and the ways in to its orders and
// products. No
// shops (an account not linked to one yet) → an empty state that says who
// can fix it. Presentational: the page reads the shops on the server.
import { ClipboardList, ExternalLink, Package, Store } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { shopPath } from "@/features/catalog/paths";
import { Link } from "@/features/i18n/navigation";
import { cn } from "@/lib/cn";
import { adminOrdersPath, adminProductsPath } from "../admin-path";
import type { MyShop } from "../server/admin-session";

type MyShopsProps = { shops: MyShop[]; className?: string };

export function MyShops({ shops, className }: MyShopsProps) {
  const t = useTranslations("Admin");
  const tProducts = useTranslations("AdminProducts");

  if (shops.length === 0) {
    return (
      <EmptyState
        className={className}
        icon={<Store />}
        title={t("noShopsTitle")}
        description={t("noShopsDescription")}
      />
    );
  }

  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
      {shops.map((shop) => (
        <li key={shop.id}>
          <Card className="h-full">
            <CardHeader className="flex-row items-start justify-between gap-3">
              <CardTitle as="h2">{shop.name}</CardTitle>
              <Badge variant="outline">{t(`role.${shop.role}`)}</Badge>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              {t("shopHint")}
            </CardContent>
            <CardFooter className="mt-auto flex-wrap">
              <Button asChild>
                <Link href={adminOrdersPath(shop.slug)}>
                  <ClipboardList aria-hidden />
                  {t("orders")}
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={adminProductsPath(shop.slug)}>
                  <Package aria-hidden />
                  {tProducts("title")}
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href={shopPath(shop.slug)}>
                  <ExternalLink aria-hidden />
                  {t("viewShop")}
                </Link>
              </Button>
            </CardFooter>
          </Card>
        </li>
      ))}
    </ul>
  );
}
