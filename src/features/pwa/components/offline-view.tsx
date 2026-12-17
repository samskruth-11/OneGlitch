// OfflineView: the page the service worker shows when a page can't load
// for lack of a connection (public/sw.js saves it at install, one per
// language). Same family as the not-found and error pages (EmptyState with
// an h1), plus what still works, so the shopper knows what they can do.
//
// It holds nothing personal and nothing that changes per shop: the worker
// shows the same saved copy for every page that fails. Text comes in as
// props, so this stays a Server Component (only ReloadButton ships JS).
import Link from "next/link";
import { ShoppingBag, Store, WifiOff, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";
import { ReloadButton } from "./reload-button";

type OfflineViewProps = {
  title: string;
  description: string;
  /** What still works offline, then what needs a connection. */
  notes: { cart: string; pages: string; needsConnection: string };
  retryLabel: string;
  home: { label: string; href: string };
};

export function OfflineView({
  title,
  description,
  notes,
  retryLabel,
  home,
}: OfflineViewProps) {
  const items: { icon: LucideIcon; text: string }[] = [
    { icon: ShoppingBag, text: notes.cart },
    { icon: Store, text: notes.pages },
    { icon: WifiOff, text: notes.needsConnection },
  ];

  return (
    <Container as="main" className="flex flex-1 items-center justify-center">
      <EmptyState
        titleAs="h1"
        icon={<WifiOff />}
        title={title}
        description={description}
        action={
          <div className="flex flex-col items-center gap-6">
            <ul className="flex max-w-xs flex-col gap-3 text-left">
              {items.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3 text-sm text-body">
                  <Icon
                    aria-hidden
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                  />
                  {text}
                </li>
              ))}
            </ul>
            <div className="flex flex-col items-center gap-2 sm:flex-row">
              <ReloadButton label={retryLabel} />
              <Button asChild variant="ghost">
                <Link href={home.href}>{home.label}</Link>
              </Button>
            </div>
          </div>
        }
      />
    </Container>
  );
}
