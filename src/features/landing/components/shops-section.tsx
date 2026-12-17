// ShopsSection: "Shops open now", the landing page's main way in. The rows
// stream in Suspense: at build time they're prerendered into the page, so
// the home page stays static; the skeleton shows only if the cache has to
// be filled again.
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { ShopRowsSkeleton } from "@/features/catalog/components/shop-rows";
import { ShopShowcase } from "@/features/catalog/components/shop-showcase";
import { LANDING_SECTIONS } from "../sections";
import { SectionHeading } from "./section-heading";

const TITLE_ID = "shops-title";

export function ShopsSection() {
  const t = useTranslations("Home.shops");

  return (
    <section
      id={LANDING_SECTIONS.shops}
      aria-labelledby={TITLE_ID}
      className="scroll-mt-4"
    >
      <Container width="wide" className="pb-10">
        {/* The rule on an inner box, so it spans the content, not the
            container's side margins. */}
        <div className="border-t pt-14 sm:pt-20">
          <SectionHeading id={TITLE_ID} title={t("title")} note={t("note")} />
          <Suspense fallback={<ShopRowsSkeleton label={t("loading")} />}>
            <ShopShowcase />
          </Suspense>
        </div>
      </Container>
    </section>
  );
}
