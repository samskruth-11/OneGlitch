import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { AdminOrder } from "../admin-order";
import { OrderRowCells } from "./order-row";

const order: AdminOrder = {
  id: "0b7c2f4e-8a51-4d8a-9a51-2f4b0c9d1e23",
  placedAt: "2026-12-12T05:30:00+00:00",
  paidAt: "2026-12-12T05:31:00+00:00",
  customer: { name: "Asha Rao", phone: "9876543210" },
  address: "12, 2nd Cross, Vidyanagar, Hubballi",
  status: "confirmed",
  statusChangedAt: "2026-12-12T05:31:00+00:00",
  refund: null,
  totalPaise: 13000,
  lines: [{ name: { en: "Milk bread", kn: "ಹಾಲು ಬ್ರೆಡ್" }, quantity: 2 }],
};

type RowProps = Partial<Parameters<typeof OrderRowCells>[0]>;

const row = (props: RowProps = {}) => (
  <div role="table">
    <div role="row">
      <OrderRowCells order={order} moving={null} onMove={vi.fn()} {...props} />
    </div>
  </div>
);

const renderRow = (props: RowProps = {}) => renderWithIntl(row(props));

describe("OrderRowCells", () => {
  it("shows who, what, where, the status, and a number to call", () => {
    renderRow();
    expect(screen.getAllByRole("cell")).toHaveLength(6);
    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("Accepted")).toBeInTheDocument();
    expect(screen.getByText("2 × Milk bread")).toBeInTheDocument();
    // In its own column on a laptop, under the customer on a tablet.
    expect(
      screen.getAllByText("12, 2nd Cross, Vidyanagar, Hubballi"),
    ).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: "Call Asha Rao, 98765 43210" }),
    ).toHaveAttribute("href", "tel:+919876543210");
  });

  // What the checkout saves since the address has separate fields: a line
  // each. The board shows the text as it is, keeping the lines (pre-line),
  // so the rider reads the flat, the street, the landmark and the PIN code.
  it("shows an address from the four checkout fields whole, a line each", () => {
    const address =
      "12, Sai Residency\n2nd Cross, Vidyanagar\nLandmark: Near the bus stop\n580021";
    renderRow({ order: { ...order, address } });

    const shown = screen.getAllByText(/^12, Sai Residency/);
    expect(shown).toHaveLength(2);
    for (const element of shown) {
      expect(element.textContent).toBe(address);
      expect(element).toHaveClass("whitespace-pre-line");
    }
  });

  // The row used to show three lines and "+ 2 more
  // items", with no way to see the rest, so an order could be packed short.
  it("shows every line of the order, however many", () => {
    const lines = ["A", "B", "C", "D", "E"].map((en, index) => ({
      name: { en },
      quantity: index + 1,
    }));
    renderRow({ order: { ...order, lines } });
    expect(
      screen.getAllByRole("listitem").map((item) => item.textContent),
    ).toEqual(["1 × A", "2 × B", "3 × C", "4 × D", "5 × E"]);
    expect(screen.queryByText(/more item/)).not.toBeInTheDocument();
  });

  it("offers the one next step, and cancelling", () => {
    const onMove = vi.fn();
    renderRow({ onMove });
    fireEvent.click(screen.getByRole("button", { name: "Mark as packed" }));
    // With the status the button was drawn for.
    expect(onMove).toHaveBeenCalledWith("packed", "confirmed");
  });

  it("asks before cancelling, and cancels only on yes", () => {
    const onMove = vi.fn();
    renderRow({ onMove });

    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    const dialog = screen.getByRole("dialog", { name: "Cancel this order?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep order" }));
    expect(onMove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
    fireEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Yes, cancel order",
      }),
    );
    expect(onMove).toHaveBeenCalledWith("cancelled", "confirmed");
  });

  // The board refetches behind the open dialog. A colleague sent
  // the order out; this owner, who chose to cancel a NEW order, confirms.
  // The move must carry "placed", so the database refuses it.
  it.each(["out_for_delivery", "delivered"] as const)(
    "cancels from the status the dialog was opened on, though the row now says %s",
    (now) => {
      const onMove = vi.fn();
      const placed = { ...order, status: "placed" as const };
      const { rerender } = renderRow({ onMove, order: placed });

      fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
      rerender(row({ onMove, order: { ...order, status: now } }));
      fireEvent.click(
        within(screen.getByRole("dialog")).getByRole("button", {
          name: "Yes, cancel order",
        }),
      );

      expect(onMove).toHaveBeenCalledExactlyOnceWith("cancelled", "placed");
    },
  );

  // Focus used to fall to <body> (the dialog had no trigger).
  it("puts focus back on 'Cancel order' when the dialog is dismissed", async () => {
    renderRow();
    const cancel = screen.getByRole("button", { name: "Cancel order" });
    cancel.focus();
    fireEvent.click(cancel);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(cancel).toHaveFocus());
  });

  it("says 'Saving…' by the status; both buttons stay focusable but do nothing while a move saves", () => {
    const onMove = vi.fn();
    renderRow({ moving: "packed", onMove });
    expect(screen.getByText("Saving…")).toBeInTheDocument();
    const next = screen.getByRole("button", { name: "Mark as packed" });
    const cancel = screen.getByRole("button", { name: "Cancel order" });
    for (const button of [next, cancel]) {
      // aria-disabled, not disabled: the button just pressed keeps focus.
      expect(button).toHaveAttribute("aria-disabled", "true");
      expect(button).toBeEnabled();
      fireEvent.click(button);
    }
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has no buttons once delivered or cancelled", () => {
    for (const status of ["delivered", "cancelled"] as const) {
      const { unmount } = renderRow({ order: { ...order, status } });
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
      unmount();
    }
  });

  it("says a cancelled paid order was refunded", () => {
    renderRow({
      order: { ...order, status: "cancelled", refund: "cancelled" },
    });
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("Refunded")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  // A checkout the shopper replaced with a newer one; Razorpay took its
  // payment late and it went straight back. The shop never cancelled it.
  it("calls a replaced checkout 'Replaced', not 'Cancelled', with no buttons", () => {
    renderRow({ order: { ...order, status: "cancelled", refund: "replaced" } });
    expect(screen.getByText("Replaced")).toBeInTheDocument();
    expect(
      screen.getByText("By a newer checkout · refunded"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Cancelled")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  // The money went back: nothing to move, whatever the delivery says.
  it("offers no step for a refunded order even if its delivery looks open", () => {
    renderRow({ order: { ...order, status: "confirmed", refund: "replaced" } });
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows no refund note for an order that wasn't refunded", () => {
    renderRow();
    expect(screen.queryByText(/refunded/i)).not.toBeInTheDocument();
  });
});
