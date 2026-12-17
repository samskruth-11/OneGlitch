// SiteFooter: the end of the landing page and the legal pages: the app's
// name, what it is and the support email; three groups of links (for
// shoppers, for shop owners, legal); then the © line and the theme switch,
// as icons (13 Dec 2026).
//
// A Server Component: only ThemeToggle is a Client Component. Each group
// is its own <nav> named by its visible heading, so a screen reader's
// landmark list reads "For shoppers", "For shop owners", "Legal".
// Layout: two columns on phones (the name on its own row above), five from
// 768px (the name takes two).
import { useTranslations } from "next-intl";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { Link } from "@/features/i18n/navigation";
import {
  LANDING_SECTIONS,
  landingSectionHref,
} from "@/features/landing/sections";
import { LEGAL_PAGES, legalPath } from "@/features/legal/pages";
import { ThemeToggle } from "@/features/theme/components/theme-toggle";
import { mailtoHref } from "@/lib/mailto";

type FooterLink = { href: string; label: string };

const linkClasses =
  "inline-flex min-h-11 items-center rounded-sm text-sm text-body underline underline-offset-4 hover:text-foreground hover:decoration-2";

function LinkGroup({
  id,
  title,
  links,
}: {
  id: string;
  title: string;
  links: FooterLink[];
}) {
  return (
    <nav aria-labelledby={id}>
      <h2 id={id} className="text-sm text-muted-foreground">
        {title}
      </h2>
      <ul className="mt-1">
        {links.map((link) => (
          <li key={link.label}>
            {/* mailto: links go out as plain <a>; the rest through the
                language-aware Link. */}
            {link.href.startsWith("mailto:") ? (
              <a href={link.href} className={linkClasses}>
                {link.label}
              </a>
            ) : (
              <Link href={link.href} className={linkClasses}>
                {link.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SiteFooter() {
  const t = useTranslations("Site");
  // The legal pages' own titles, so each name is written once.
  const legal = useTranslations("Legal.pages");

  return (
    <footer className="mt-auto border-t">
      <Container width="wide" className="pt-14 pb-8">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-5 md:gap-x-12">
          <div className="col-span-2 flex flex-col gap-2">
            <p className="font-display text-display-sm">{site.name}</p>
            <p className="text-sm text-muted-foreground">{t("tagline")}</p>
            <a
              href={mailtoHref(site.supportEmail)}
              className={`${linkClasses} w-fit`}
            >
              {site.supportEmail}
            </a>
          </div>
          <LinkGroup
            id="footer-shoppers"
            title={t("forShoppers")}
            links={[
              {
                href: landingSectionHref(LANDING_SECTIONS.shops),
                label: t("shops"),
              },
              {
                href: landingSectionHref(LANDING_SECTIONS.howItWorks),
                label: t("howAnOrderTravels"),
              },
            ]}
          />
          <LinkGroup
            id="footer-owners"
            title={t("forOwners")}
            links={[
              { href: SIGN_IN_PATH, label: t("ownerSignIn") },
              {
                href: mailtoHref(
                  site.supportEmail,
                  t("addShopSubject", { name: site.name }),
                ),
                label: t("addYourShop"),
              },
            ]}
          />
          <LinkGroup
            id="footer-legal"
            title={t("legal")}
            links={LEGAL_PAGES.map((page) => ({
              href: legalPath(page),
              label: legal(`${page}.title`),
            }))}
          />
        </div>
        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
          <p className="text-sm text-muted-foreground">
            {t("copyright", { name: site.name })}
          </p>
          <ThemeToggle variant="icons" />
        </div>
      </Container>
    </footer>
  );
}
