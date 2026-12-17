import { ClipboardList, SearchX, ShoppingBag } from "lucide-react";
import { fn } from "storybook/test";
import preview from "../../../.storybook/preview";
import { Button } from "./button";
import { EmptyState } from "./empty-state";

const meta = preview.meta({
  title: "UI/EmptyState",
  component: EmptyState,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
});

/** Filters left nothing: say so, and offer the way back. */
export const NoResults = meta.story({
  args: {
    icon: <SearchX />,
    title: "No products match these filters",
    description: "Try fewer filters, or clear them to see everything.",
    action: (
      <Button variant="outline" onClick={fn()}>
        Clear filters
      </Button>
    ),
  },
});

export const EmptyCart = meta.story({
  args: {
    icon: <ShoppingBag />,
    title: "Your cart is empty",
    description: "Add something from the shop and it will show up here.",
    action: (
      <Button asChild>
        <a href="#shop">Browse products</a>
      </Button>
    ),
  },
});

/** The admin's order list before the first order. No action needed. */
export const NoOrders = meta.story({
  args: {
    icon: <ClipboardList />,
    title: "No orders yet",
    description: "New orders appear here as soon as they're paid.",
  },
});
