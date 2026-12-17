import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TryBoard } from "./try-board";
import { tryBoardFixture } from "./try-board-fixture";

function renderBoard() {
  render(<TryBoard {...tryBoardFixture} />);
  // The wide table and the phone list are both in the page (CSS picks
  // one); the tests use the table.
  return within(screen.getByRole("table"));
}

describe("TryBoard", () => {
  it("moves the first order along with the real board's words", () => {
    const table = renderBoard();
    const first = table.getByRole("row", { name: /^4821/ });
    expect(within(first).getByText("New")).toBeInTheDocument();

    fireEvent.click(
      within(first).getByRole("button", { name: "Accept order" }),
    );

    expect(within(first).getByText("Accepted")).toBeInTheDocument();
    expect(
      within(first).getByRole("button", { name: "Mark as packed" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Order 4821 is now Accepted.",
    );
  });

  it("offers to start again once the order is delivered", () => {
    const table = renderBoard();
    const first = table.getByRole("row", { name: /^4821/ });
    for (const name of [
      "Accept order",
      "Mark as packed",
      "Send out for delivery",
      "Mark as delivered",
    ]) {
      fireEvent.click(within(first).getByRole("button", { name }));
    }
    expect(within(first).getByText("Delivered")).toBeInTheDocument();

    fireEvent.click(within(first).getByRole("button", { name: "Start again" }));

    expect(within(first).getByText("New")).toBeInTheDocument();
  });

  it("leaves the other orders as they are", () => {
    const table = renderBoard();
    fireEvent.click(table.getByRole("button", { name: "Accept order" }));

    const other = table.getByRole("row", { name: /^4820/ });
    expect(within(other).getByText("New")).toBeInTheDocument();
    expect(within(other).queryByRole("button")).not.toBeInTheDocument();
  });
});
