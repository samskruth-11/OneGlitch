import { NextIntlClientProvider } from "next-intl";
import { expect } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { Card } from "@/components/ui/card";
import { type OrderStatus, orderProgress } from "../order-status";
import { OrderProgress } from "./order-progress";

const base: OrderStatus = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  placedAt: "2026-12-11T13:04:33+00:00",
  totalPaise: 12550,
  payment: "paid",
  delivery: "placed",
  updatedAt: "2026-12-11T13:04:33+00:00",
  lines: [{ name: { en: "Ladi pav (6 pcs)" }, quantity: 2 }],
};

const progressAt = (patch: Partial<OrderStatus>) => {
  const progress = orderProgress({ ...base, ...patch });
  if (progress.kind !== "progress") throw new Error("not in progress");
  return progress;
};

const meta = preview.meta({
  title: "Orders/OrderProgress",
  component: OrderProgress,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: { progress: progressAt({}) },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Card className="max-w-sm p-6">
          <Story />
        </Card>
      </NextIntlClientProvider>
    ),
  ],
});

/** Paid; the shop hasn't accepted it yet. */
export const Paid = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(6);
  },
});

/** Payment still being confirmed: a clock on "Payment confirmed". */
export const ConfirmingPayment = meta.story({
  args: { progress: progressAt({ payment: "created" }) },
});

export const OutForDelivery = meta.story({
  args: { progress: progressAt({ delivery: "out_for_delivery" }) },
});

export const Delivered = meta.story({
  args: { progress: progressAt({ delivery: "delivered" }) },
});
