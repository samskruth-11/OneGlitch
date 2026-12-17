// Container: the page's content column. Header, main and footer all use it,
// so their left edges line up at every width. 16px side margins on phones
// (the narrowest phones are 360px), 24px from 640px; 1024px wide at most
// (four 238px product cards, measured in Step 18c).
//
// `width="wide"` (the landing and legal pages): 1152px at most, with 40px
// margins from 1024px, so big headlines and the shop rows' photos get room.
// A page uses one width for its header, main and footer.
//
//   <Container as="main" id="main">…</Container>
import type { ComponentProps, ElementType } from "react";
import { cn } from "@/lib/cn";

type ContainerProps = ComponentProps<"div"> & {
  /** The element to render: a landmark (header, main, footer) or a div. */
  as?: ElementType;
  width?: "default" | "wide";
};

export function Container({
  as: Comp = "div",
  width = "default",
  className,
  ...props
}: ContainerProps) {
  return (
    <Comp
      data-slot="container"
      className={cn(
        "mx-auto w-full px-4 sm:px-6",
        width === "wide" ? "max-w-6xl lg:px-10" : "max-w-5xl",
        className,
      )}
      {...props}
    />
  );
}
