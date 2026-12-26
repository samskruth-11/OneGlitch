import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import { sampleOrder } from "./order-fixtures";
import { OrderActions } from "./order-actions";

describe("OrderActions: the cancel dialog", () => {
  // The board lists paid orders only, and cancelling one records a full
  // refund and queues the refund email (migration refund_email): the dialog
  // says what will happen.
  it("tells the owner the customer is refunded in full and emailed", () => {
    renderWithIntl(
      <OrderActions order={sampleOrder} moving={null} onMove={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));

    const dialog = screen.getByRole("dialog", { name: "Cancel this order?" });
    expect(dialog).toHaveAccessibleDescription(
      "Asha Rao's order of ₹130 will be cancelled and the full amount refunded. They'll get an email about the refund, and their order page will say it's cancelled. This can't be undone.",
    );
  });
});
