import { NextIntlClientProvider } from "next-intl";
import { expect, fn } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import type { OrderStatus } from "../order-status";
import { OrderStatusView } from "./order-status-view";

const status: OrderStatus = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T13:04:33+00:00",
  totalPaise: 12550,
  payment: "paid",
  delivery: "packed",
  updatedAt: "2026-12-11T13:20:00+00:00",
  lines: [
    { name: { en: "Ladi pav (6 pcs)" }, quantity: 2 },
    { name: { en: "Milk bread, 400 g" }, quantity: 1 },
  ],
};

const meta = preview.meta({
  title: "Orders/OrderStatusView",
  component: OrderStatusView,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    status,
    shopHref: "/store/kesari-oven",
    connection: "live",
    updateFailed: false,
    checking: false,
    checkedAt: Date.parse("2026-12-11T13:11:00Z"),
    onCheckNow: fn(),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

const at = (patch: Partial<OrderStatus>) => ({
  status: { ...status, ...patch },
});

/** Packed, connected: the steps so far ticked, "Packed" current, live. */
export const Packed = meta.story({
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Packed and ready to go" }),
    ).toBeVisible();
  },
});

/** Razorpay said "paid" but the webhook hasn't landed yet. */
export const ConfirmingPayment = meta.story({
  args: at({ payment: "created", delivery: "placed" }),
});

/** Paid; waiting for the shop to accept it. */
export const Paid = meta.story({ args: at({ delivery: "placed" }) });

export const OutForDelivery = meta.story({
  args: at({ delivery: "out_for_delivery" }),
});

export const Delivered = meta.story({ args: at({ delivery: "delivered" }) });

/** The shop cancelled: no steps to follow. */
export const Cancelled = meta.story({ args: at({ delivery: "cancelled" }) });

/** The shop cancelled a paid order: the payment was refunded. */
export const CancelledAndRefunded = meta.story({
  args: at({ delivery: "cancelled", refund: "cancelled" }),
});

/** A payment that landed on a checkout already replaced: refunded. */
export const ReplacedCheckout = meta.story({
  args: at({ delivery: "cancelled", refund: "replaced" }),
});

/** Razorpay reported a failed payment; the shop hasn't moved the order. */
export const PaymentFailed = meta.story({
  args: at({ payment: "failed", delivery: "placed" }),
});

/** First render (also the server's): not connected yet. */
export const Connecting = meta.story({ args: { connection: "connecting" } });

/** Couldn't connect: asks every 30 s, and the shopper can check now. */
export const Offline = meta.story({
  args: { connection: "offline" },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check now" }));
    await expect(args.onCheckNow).toHaveBeenCalled();
  },
});

/** The last check failed: the status from before stays, and says so. */
export const UpdateFailed = meta.story({
  args: { connection: "offline", updateFailed: true },
});

/** A long order with a long product name. */
export const LongOrder = meta.story({
  args: at({
    delivery: "confirmed",
    lines: [
      { name: { en: "Ladi pav (6 pcs)" }, quantity: 4 },
      { name: { en: "Milk bread, 400 g" }, quantity: 2 },
      { name: { en: "Rava rusk, 300 g" }, quantity: 1 },
      {
        name: { en: "Eggless dry fruit cake with cashew and raisins, 500 g" },
        quantity: 1,
      },
    ],
  }),
});
