// The frame around the legal pages (/privacy, /terms, /refunds, /delivery):
// the same header and footer as the landing page. A route group, so the
// URLs stay short (the "(legal)" folder isn't part of them). Each page
// renders its own <main> (LegalPageView).
import type { ReactNode } from "react";
import { SiteFooter } from "@/features/shell/components/site-footer";
import { SiteHeader } from "@/features/shell/components/site-header";

export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SiteHeader />
      {children}
      <SiteFooter />
    </>
  );
}
