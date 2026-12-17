import preview from "../../../.storybook/preview";
import { Card } from "./card";
import { Skeleton } from "./skeleton";

const meta = preview.meta({
  title: "UI/Skeleton",
  component: Skeleton,
  tags: ["autodocs"],
  args: { className: "h-4 w-48" },
});

/** One line of text still loading. Size it with classes. */
export const Line = meta.story({});

/**
 * The shape of a product card: photo, name, price. The container announces
 * "Loading products" once; the grey boxes themselves are hidden from screen
 * readers.
 */
export const ProductCard = meta.story({
  render: () => (
    <div role="status" aria-busy="true" className="w-56">
      <span className="sr-only">Loading products</span>
      <Card className="gap-3 p-3">
        <Skeleton className="aspect-square w-full rounded-md" />
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
      </Card>
    </div>
  ),
});
