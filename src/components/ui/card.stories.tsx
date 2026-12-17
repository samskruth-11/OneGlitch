import preview from "../../../.storybook/preview";
import { Button } from "./button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "./card";

const meta = preview.meta({
  title: "UI/Card",
  component: Card,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
});

/** Every part: header, content and a footer with the main action. */
export const OrderSummary = meta.story({
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Order summary</CardTitle>
        <CardDescription>3 items from Lakshmi Stores</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm">
          <dt>Items</dt>
          <dd className="tabular-nums">₹420.00</dd>
          <dt>Delivery</dt>
          <dd className="tabular-nums">₹30.00</dd>
          <dt className="font-medium text-foreground">Total</dt>
          <dd className="font-medium text-foreground tabular-nums">₹450.00</dd>
        </dl>
      </CardContent>
      <CardFooter>
        <Button className="w-full">Checkout</Button>
      </CardFooter>
    </Card>
  ),
});

/** Just a header and some text. */
export const Simple = meta.story({
  render: () => (
    <Card>
      <CardHeader>
        <CardTitle>Delivery address</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-sm">12, 4th Cross, Vidyanagar, Hubballi 580021</p>
      </CardContent>
    </Card>
  ),
});
