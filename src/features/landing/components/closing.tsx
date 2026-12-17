// Closing: the landing page's last word, for shop owners who scrolled this
// far: who it's for, "Contact us to add your shop" (an email with its
// subject filled in: shops are added by us, there's no sign-up form) and
// "Visit a shop first" for anyone not ready yet.
// Headline and words side by side from 1024px, aligned at the bottom.
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import { Link } from "@/features/i18n/navigation";
import { mailtoHref } from "@/lib/mailto";
import { LANDING_SECTIONS, landingSectionHref } from "../sections";

const TITLE_ID = "closing-title";

export function Closing() {
  const t = useTranslations("Home.closing");

  return (
    <section aria-labelledby={TITLE_ID}>
      <Container
        width="wide"
        className="grid items-end gap-8 py-20 sm:py-28 lg:grid-cols-12 lg:gap-16 lg:py-36"
      >
        <h2
          id={TITLE_ID}
          className="font-display text-display-hero text-balance lg:col-span-7"
        >
          {t("title")}
        </h2>
        <div className="flex flex-col gap-6 lg:col-span-5">
          <p className="text-lg text-body">{t("text", { name: site.name })}</p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <a
                href={mailtoHref(
                  site.supportEmail,
                  t("subject", { name: site.name }),
                )}
              >
                {t("contact")}
              </a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={landingSectionHref(LANDING_SECTIONS.shops)}>
                {t("visitShop")}
              </Link>
            </Button>
          </div>
        </div>
      </Container>
    </section>
  );
}
