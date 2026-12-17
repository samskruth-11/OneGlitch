// NotFoundView: the body of both 404 pages. `[locale]/not-found.tsx` shows
// it for notFound() calls inside the app (an unknown shop reached by a
// click); `global-not-found.tsx` shows it for URLs no route matches. Text
// comes in as props, so each page reads it the way its place allows (see
// those files) and this stays a plain Server Component.
import Link from "next/link";
import { MapPinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { EmptyState } from "@/components/ui/empty-state";

type NotFoundViewProps = {
  title: string;
  description: string;
  home: { label: string; href: string };
};

export function NotFoundView({ title, description, home }: NotFoundViewProps) {
  return (
    <Container as="main" className="flex flex-1 items-center justify-center">
      <EmptyState
        titleAs="h1"
        icon={<MapPinOff />}
        title={title}
        description={description}
        action={
          <Button asChild>
            <Link href={home.href}>{home.label}</Link>
          </Button>
        }
      />
    </Container>
  );
}
