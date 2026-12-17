// Hero: the landing page's first screen. What this is, in one line; how it
// works, in three sentences; the two ways in (open a real shop, or see them
// all); a line for shop owners; and beside it the order slip, the page's
// one animated moment (DECISIONS 2026-12-13 "Landing page").
//
// A Server Component with no browser JavaScript: the slip's animation is
// pure CSS and plays once, on load (no "play again" link since
// 14 Dec 2026: sites don't offer one). One column on phones and tablets
// (the slip under the words); words and slip side by side from 1024px.
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { shopPath } from "@/features/catalog/paths";
import { Link } from "@/features/i18n/navigation";
import { SAMPLE_ORDER } from "../sample-order";
import { LANDING_SECTIONS, landingSectionHref } from "../sections";
import { OrderSlip } from "./order-slip";

export function Hero() {
  const t = useTranslations("Home.hero");
  const shop = SAMPLE_ORDER.shop;

  return (
    <Container
      width="wide"
      className="grid items-center gap-14 pt-6 pb-16 sm:pt-12 lg:grid-cols-12 lg:gap-16 lg:pt-16 lg:pb-28"
    >
      <div className="flex flex-col gap-7 lg:col-span-7">
        <h1 className="font-display text-display-hero text-balance">
          {t("title")}
        </h1>
        <p className="max-w-xl text-lg text-body sm:text-xl">
          {t("intro", { name: site.name })}
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Button asChild size="lg">
            <Link href={shopPath(shop.slug)}>
              {t("visitShop", { shop: shop.name })}
            </Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link href={landingSectionHref(LANDING_SECTIONS.shops)}>
              {t("seeAllShops")}
            </Link>
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {t.rich("ownerLine", {
            name: site.name,
            link: (chunks) => (
              <Link
                href={SIGN_IN_PATH}
                className="rounded-sm text-foreground underline underline-offset-4 hover:decoration-2"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
      <div className="flex flex-col items-center lg:col-span-5">
        <OrderSlip />
      </div>
    </Container>
  );
}
