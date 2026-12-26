// A preview of the receipt email (sent from the email outbox, built in
// supabase/functions/_shared/email/receipt-email.ts): its HTML in a
// frame, as an email app would show it. Not a component of the app.
import preview from "../../../.storybook/preview";
import {
  type Receipt,
  receiptEmail,
} from "../../../supabase/functions/_shared/email/receipt-email";

function ReceiptEmailPreview({ receipt }: { receipt: Receipt }) {
  const { html } = receiptEmail(receipt);
  return (
    <iframe
      title="Receipt email"
      srcDoc={html}
      style={{ width: "100%", maxWidth: 640, height: 1120, border: 0 }}
    />
  );
}

const meta = preview.meta({
  title: "Emails/Receipt",
  component: ReceiptEmailPreview,
  parameters: { layout: "fullscreen" },
  args: {
    receipt: {
      shop: { name: "Kesari Oven", city: "Hubballi" },
      orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
      orderPath: "/store/kesari-oven/order/0123456789abcdef0123456789abcdef",
      paidAt: "2026-12-11T06:37:54Z",
      razorpayPaymentId: "pay_Pw3zQ8fake01",
      customer: {
        name: "Asha Rao",
        // As the checkout saves it: the form's four fields, a line each.
        address:
          "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021",
      },
      lines: [
        { name: "Ladi pav (6 pcs)", quantity: 2, unitPricePaise: 4000 },
        { name: "Milk bread, 400 g", quantity: 1, unitPricePaise: 4550 },
      ],
      totalPaise: 12550,
    },
  },
});

/** The receipt for a two-line order. */
export const Default = meta.story({});

/** A long name, a long line and a three-line address. */
export const LongOrder = meta.story({
  args: {
    receipt: {
      ...meta.input.args!.receipt!,
      customer: {
        name: "Venkatesh Narayanaswamy Kulkarni",
        address:
          "Flat 304, Sai Krupa Residency\nNear Hanuman Temple, 4th Main Road\nVidyanagar, Hubballi 580021",
      },
      lines: [
        { name: "Ladi pav (6 pcs)", quantity: 4, unitPricePaise: 4000 },
        {
          name: "Eggless dry fruit cake with cashew and raisins, 500 g",
          quantity: 1,
          unitPricePaise: 52000,
        },
      ],
      totalPaise: 68000,
    },
  },
});
