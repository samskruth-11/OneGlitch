// A preview of the refund email (sent from the email outbox when a shop
// cancels a paid order, or a payment lands on a replaced checkout; built in
// supabase/functions/_shared/email/refund-email.ts): its HTML in a frame,
// as an email app would show it. Not a component of the app.
import preview from "../../../.storybook/preview";
import {
  type Refund,
  refundEmail,
} from "../../../supabase/functions/_shared/email/refund-email";

function RefundEmailPreview({ refund }: { refund: Refund }) {
  const { html } = refundEmail(refund);
  return (
    <iframe
      title="Refund email"
      srcDoc={html}
      style={{ width: "100%", maxWidth: 640, height: 1080, border: 0 }}
    />
  );
}

const meta = preview.meta({
  title: "Emails/Refund",
  component: RefundEmailPreview,
  parameters: { layout: "fullscreen" },
  args: {
    refund: {
      shop: { name: "Kesari Oven", city: "Hubballi" },
      orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
      orderPath: "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
      refundedAt: "2026-12-24T06:37:54Z",
      razorpayPaymentId: "pay_Pw3zQ8fake01",
      customer: { name: "Asha Rao" },
      lines: [
        { name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 },
        { name: "Milk bread, 400 g", quantity: 1, unitPricePaise: 4550 },
      ],
      refundedPaise: 12550,
    },
  },
});

/** The refund for a two-line order the shop cancelled. */
export const Default = meta.story({});

/** A payment that came through on a checkout already replaced by a newer one. */
export const ReplacedCheckout = meta.story({
  args: {
    refund: { ...meta.input.args!.refund!, reason: "replaced" },
  },
});

/** A long name and a long line. */
export const LongOrder = meta.story({
  args: {
    refund: {
      ...meta.input.args!.refund!,
      customer: { name: "Venkatesh Narayanaswamy Kulkarni" },
      lines: [
        { name: "Ladi pav (6 pcs)", quantity: 4, unitPricePaise: 4000 },
        {
          name: "Eggless dry fruit cake with cashew and raisins, 500 g",
          quantity: 1,
          unitPricePaise: 52000,
        },
      ],
      refundedPaise: 68000,
    },
  },
});
