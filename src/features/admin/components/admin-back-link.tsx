// AdminBackLink: the small "‹ Your shops" / "‹ Products" link above an
// admin page's heading: one step up, always in the same place. Muted until
// hovered; the focus ring comes from the base styles.
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";
import { Link } from "@/features/i18n/navigation";

export function AdminBackLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft aria-hidden className="size-4" />
      {children}
    </Link>
  );
}
