import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { OrderStatus } from "../order-status";
import {
  OrderStatusView,
  type OrderStatusViewProps,
} from "./order-status-view";

const status: OrderStatus = {
  orderId: "0b7c2f4e-9a51-4c1e-8f7d-2a6b3c4d5e6f",
  shop: { slug: "kesari-oven", name: "Kesari Oven" },
  // 13:04 UTC is 6:34 pm IST.
  placedAt: "2026-12-11T13:04:33+00:00",
  totalPaise: 12550,
  payment: "paid",
  delivery: "packed",
  updatedAt: "2026-12-11T13:20:00+00:00",
  lines: [
    { name: { en: "Ladi pav (6 pcs)", kn: "ಲಾಡಿ ಪಾವ್" }, quantity: 2 },
    { name: { en: "Milk bread, 400 g" }, quantity: 1 },
  ],
};

const renderView = (props: Partial<OrderStatusViewProps> = {}) =>
  renderWithIntl(
    <OrderStatusView
      status={status}
      shopHref="/store/kesari-oven"
      connection="live"
      updateFailed={false}
      checking={false}
      checkedAt={Date.parse("2026-12-11T13:11:00Z")}
      onCheckNow={() => {}}
      {...props}
    />,
  );

const withStatus = (patch: Partial<OrderStatus>) => ({
  status: { ...status, ...patch },
});

describe("OrderStatusView", () => {
  it("leads with where the order is, its reference and when it was placed, in IST", () => {
    renderView();
    expect(
      screen.getByRole("heading", { level: 1, name: "Packed and ready to go" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Order 0B7C2F4E/)).toHaveTextContent(
      /Placed 11 Dec,? 6:34\s?pm/i,
    );
  });

  it("marks the current step and says each step's state", () => {
    renderView();
    const current = screen
      .getAllByRole("listitem")
      .find((li) => li.getAttribute("aria-current") === "step");
    expect(current).toHaveTextContent("Packed, done");
    expect(screen.getByText("Out for delivery")).toHaveTextContent(
      "Out for delivery, not yet",
    );
  });

  it("says the payment is being confirmed while it isn't paid", () => {
    renderView(withStatus({ payment: "created", delivery: "placed" }));
    expect(
      screen.getByRole("heading", { name: "Confirming your payment" }),
    ).toBeInTheDocument();
    // The step says what's happening, not "Payment confirmed" beside a clock.
    expect(screen.getByText("Confirming payment")).toHaveTextContent(
      "Confirming payment, in progress",
    );
    expect(screen.queryByText("Payment confirmed")).not.toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
  });

  it("shows no steps for a cancelled order or a failed payment", () => {
    const { unmount } = renderView(withStatus({ delivery: "cancelled" }));
    expect(
      screen.getByRole("heading", { name: "This order was cancelled" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Order placed")).not.toBeInTheDocument();
    unmount();

    renderView(withStatus({ payment: "failed", delivery: "placed" }));
    expect(
      screen.getByRole("heading", { name: "Your payment didn’t go through" }),
    ).toBeInTheDocument();
  });

  it("says a replaced checkout was refunded, never that the shop cancelled it", () => {
    renderView(withStatus({ delivery: "cancelled", refund: "replaced" }));
    expect(
      screen.getByRole("heading", { name: "This checkout was replaced" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/A newer checkout took its place/),
    ).toHaveTextContent("Your newer checkout isn’t affected.");
    expect(screen.queryByText(/cancelled this order/)).not.toBeInTheDocument();
    expect(screen.queryByText("Order placed")).not.toBeInTheDocument();
    const order = screen.getByRole("region", { name: "Your order" });
    expect(within(order).getByText("Refunded")).toBeInTheDocument();
  });

  it("says a paid order the shop cancelled was refunded", () => {
    renderView(withStatus({ delivery: "cancelled", refund: "cancelled" }));
    expect(
      screen.getByRole("heading", { name: "This order was cancelled" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Kesari Oven cancelled this order and refunded your payment/,
      ),
    ).toBeInTheDocument();
    const order = screen.getByRole("region", { name: "Your order" });
    expect(within(order).getByText("Refunded")).toBeInTheDocument();
  });

  it("lists the lines in the page's language, with the paid total", () => {
    renderView();
    const order = screen.getByRole("region", { name: "Your order" });
    expect(within(order).getByText("Ladi pav (6 pcs)")).toBeInTheDocument();
    expect(within(order).getByText("× 2")).toBeInTheDocument();
    expect(within(order).getByText("Paid")).toBeInTheDocument();
  });

  it("says it's live, with no button, while connected", () => {
    renderView();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Live: this page updates by itself",
    );
    expect(
      screen.queryByRole("button", { name: "Check now" }),
    ).not.toBeInTheDocument();
  });

  it("offers Check now while offline, and calls it", () => {
    const onCheckNow = vi.fn();
    renderView({ connection: "offline", onCheckNow });
    expect(screen.getByRole("status")).toHaveTextContent(
      /Last checked 6:41\s?pm/i,
    );
    fireEvent.click(screen.getByRole("button", { name: "Check now" }));
    expect(onCheckNow).toHaveBeenCalledOnce();
  });

  it("says when an update failed and keeps the old status", () => {
    renderView({ updateFailed: true, checking: true });
    expect(screen.getByRole("status")).toHaveTextContent(
      "Couldn’t check for updates.",
    );
    expect(screen.getByRole("button", { name: "Checking…" })).toBeDisabled();
    expect(
      screen.getByRole("heading", { name: "Packed and ready to go" }),
    ).toBeInTheDocument();
  });

  it("leads back to the shop", () => {
    renderView();
    expect(
      screen.getByRole("link", { name: "Back to Kesari Oven" }),
    ).toHaveAttribute("href", "/store/kesari-oven");
  });
});
