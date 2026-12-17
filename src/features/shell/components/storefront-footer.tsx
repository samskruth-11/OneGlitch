// StorefrontFooter: the end of every shop page: the shop and its city, and
// a link back to the app's home page (its name from src/config/site.ts).
// It doesn't call the shop a demo (nothing a shopper sees does).
//
// A Server Component with no state; it sits below <main>, so its links come
// last in the Tab order.
import Link from "next/link";
import { Container } from "@/components/ui/container";
import { site } from "@/config/site";

type StorefrontFooterProps = {
  shopName: string;
  city: string;
};

export function StorefrontFooter({ shopName, city }: StorefrontFooterProps) {
  return (
    <footer className="mt-auto border-t">
      <Container className="flex flex-col gap-2 py-8 text-sm text-muted-foreground sm:flex-row sm:items-start sm:justify-between sm:gap-8">
        <p className="font-medium text-foreground">
          {shopName} · {city}
        </p>
        <p>
          Made with{" "}
          <Link
            href="/"
            className="rounded-sm text-foreground underline underline-offset-4 hover:decoration-2"
          >
            {site.name}
          </Link>
        </p>
      </Container>
    </footer>
  );
}
