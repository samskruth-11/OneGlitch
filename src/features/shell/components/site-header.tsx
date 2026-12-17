// SiteHeader: the top of the landing page and the legal pages: the app's
// name (back home), links to the landing page's sections, the theme menu
// and "Owner sign in".
//
// A Server Component: only ThemeMenu is a Client Component. Not sticky
// (unlike the shop header, there's no cart to keep in reach). On phones the
// section links hide, as there's no room beside the buttons; the sections
// are one scroll down.
import { useTranslations } from "next-intl";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { Link } from "@/features/i18n/navigation";
import {
  LANDING_SECTIONS,
  landingSectionHref,
} from "@/features/landing/sections";
import { ThemeMenu } from "@/features/theme/components/theme-menu";
import { SkipLink } from "./skip-link";

export function SiteHeader() {
  const t = useTranslations("Site");
  const sections = [
    { id: LANDING_SECTIONS.shops, label: t("shops") },
    { id: LANDING_SECTIONS.howItWorks, label: t("howItWorks") },
    { id: LANDING_SECTIONS.owners, label: t("forOwners") },
  ];

  return (
    // relative: the skip link's focus position is measured from here.
    <header className="relative">
      <SkipLink />
      <Container
        width="wide"
        className="flex h-20 items-center justify-between gap-4"
      >
        <Link href="/" className="rounded-sm font-display text-display-sm">
          {site.name}
        </Link>
        <nav aria-label={t("mainNav")} className="hidden md:block">
          <ul className="flex gap-6 lg:gap-8">
            {sections.map((section) => (
              <li key={section.id}>
                <Link
                  href={landingSectionHref(section.id)}
                  className="inline-flex min-h-11 items-center rounded-sm text-base text-body transition-colors duration-(--duration-fast) ease-standard hover:text-foreground"
                >
                  {section.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          <ThemeMenu />
          <Link
            href={SIGN_IN_PATH}
            className={buttonVariants({ variant: "outline" })}
          >
            {t("ownerSignIn")}
          </Link>
        </div>
      </Container>
    </header>
  );
}
