// The frame of the shop owner's pages (/admin/...). `(admin)` is a route
// group: it keeps the admin's routes apart from the storefront's in the
// folder tree without changing the URL.
//
// The bar starts with the skip link ("Skip to content", shown on keyboard
// focus), then shows the app, the theme menu and, when signed in, the account
// corner (email, Sign out), which reads the session and so streams in its
// own Suspense boundary: the rest of the frame stays static. Who may see
// which page is checked by the proxy, the pages (admin-session.ts) and RLS.
// Laptop and tablet first, still usable on a phone (SPEC §1).
import type { Metadata } from "next";
import { Suspense } from "react";
import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { site } from "@/config/site";
import { Link } from "@/features/i18n/navigation";
import { Container } from "@/components/ui/container";
import { Toaster } from "@/components/ui/toaster";
import { AdminAccount } from "@/features/admin/components/admin-account";
import { MAIN_ID, SkipLink } from "@/features/shell/components/skip-link";
import { ThemeMenu } from "@/features/theme/components/theme-menu";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Admin");
  return {
    title: t("title"),
    // Owner pages have nothing for search engines.
    robots: { index: false, follow: false },
  };
}

export default function AdminLayout({
  children,
}: LayoutProps<"/[locale]/admin">) {
  const t = useTranslations("Admin");

  return (
    <>
      {/* relative: the skip link, while focused, sits over this bar. */}
      <header className="relative border-b bg-background">
        <SkipLink />
        <Container className="flex h-16 items-center justify-between gap-3">
          <p className="flex items-baseline gap-2">
            <Link href="/" className="rounded-sm font-display text-display-xs">
              {site.name}
            </Link>
            <span className="text-sm text-muted-foreground">{t("title")}</span>
          </p>
          <div className="-mr-2.5 flex items-center gap-1">
            <Suspense fallback={null}>
              <AdminAccount />
            </Suspense>
            <ThemeMenu />
          </div>
        </Container>
      </header>
      <Container as="main" id={MAIN_ID} className="flex-1 py-8">
        {children}
      </Container>
      {/* The admin's toasts ("Asha Rao's order: Packed"). */}
      <Toaster />
    </>
  );
}
