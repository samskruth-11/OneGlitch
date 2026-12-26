// The board with its list of new orders that page 1 doesn't show
// (waiting-orders.ts), in jsdom with fake reads and moves. The board's
// other behaviour is covered by its stories and by the hooks' own tests.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { AdminOrder } from "../admin-order";
import type { BoardCursor } from "../board-cursor";
import type { DeliveryStatus } from "../delivery-path";
import type { ShopOrdersDeps } from "../shop-orders-deps";
import { manyOrders, servePaidPage } from "./order-fixtures";

// The real channel and client need Supabase's address and key: fakes only.
vi.mock("../shop-channel", () => ({ subscribeToShop: vi.fn() }));
vi.mock("@/lib/supabase/browser", () => ({ createClient: vi.fn() }));
const { OrdersBoard } = await import("./orders-board");

const WAITING = "New orders not on this page";
const shopId = "11111111-1111-4111-8111-111111111111";
// 35 paid orders, newest first; only page 1 holds orders still "New".
const many = manyOrders(35);

function renderBoard(all: AdminOrder[]) {
  // Moves are remembered, so a refetch shows them as the database would.
  const saved = new Map<string, DeliveryStatus>();
  const serve = (cursor: BoardCursor | null) =>
    servePaidPage(
      all.map((o) => ({ ...o, status: saved.get(o.id) ?? o.status })),
      cursor,
    );
  const deps: ShopOrdersDeps = {
    fetchPage: vi.fn(async (_shop, cursor) => serve(cursor)),
    move: vi.fn(async (orderId, _from, to) => {
      saved.set(orderId, to);
      return { ok: true as const };
    }),
    subscribe: () => () => {},
    isOnline: () => true,
    hasSession: async () => true,
    watchSession: () => () => {},
  };
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  renderWithIntl(
    <QueryClientProvider client={client}>
      <OrdersBoard
        shopId={shopId}
        topic={`shop:${shopId}`}
        cursor={null}
        href={() => "/admin/kesari-oven/orders"}
        onPage={vi.fn()}
        initial={{
          cursor: null,
          data: serve(null),
          openedAt: new Date().toISOString(),
        }}
        deps={deps}
      />
    </QueryClientProvider>,
  );
  return deps;
}

const waitingList = () => screen.queryByRole("region", { name: WAITING });

describe("OrdersBoard's new orders not on the page", () => {
  it("shows no list when every new order is among the page's rows", () => {
    renderBoard(many);
    expect(waitingList()).not.toBeInTheDocument();
    expect(screen.getAllByRole("table")).toHaveLength(1);
    expect(screen.queryByText(/aren't on this page/)).not.toBeInTheDocument();
  });

  it("lists a late-recorded order above the table, and accepts it there", async () => {
    // Paid hours ago, so it sorts on page 3; still new.
    const late = { ...many[25]!, status: "placed" as const };
    const deps = renderBoard(many.map((o) => (o.id === late.id ? late : o)));

    const list = within(waitingList()!);
    // The header row and the one order.
    expect(list.getAllByRole("row")).toHaveLength(2);
    // The list's table comes before the page's.
    expect(screen.getAllByRole("table")[0]).toHaveAccessibleName(
      `${WAITING}, longest waiting first`,
    );
    // Screen readers hear of it from the status line.
    expect(
      within(screen.getAllByRole("status")[0]!).getByText(
        /new orders that aren't on this page/,
      ),
    ).toBeInTheDocument();

    fireEvent.click(list.getByRole("button", { name: "Accept order" }));
    await waitFor(() =>
      expect(deps.move).toHaveBeenCalledWith(late.id, "placed", "confirmed"),
    );
    // Accepted: no longer new, so the list (this was its only row) goes,
    // and stays gone after the refetch that follows the move.
    await waitFor(() => expect(waitingList()).not.toBeInTheDocument());
    await waitFor(() => expect(deps.fetchPage).toHaveBeenCalled());
    expect(waitingList()).not.toBeInTheDocument();
  });

  it("puts the order back in the list when the move is refused", async () => {
    const late = { ...many[25]!, status: "placed" as const };
    const deps = renderBoard(many.map((o) => (o.id === late.id ? late : o)));
    vi.mocked(deps.move).mockResolvedValueOnce({ ok: false, reason: "failed" });

    fireEvent.click(
      within(waitingList()!).getByRole("button", { name: "Accept order" }),
    );
    await waitFor(() => expect(deps.move).toHaveBeenCalled());
    await waitFor(() =>
      expect(
        within(waitingList()!).getByRole("button", { name: "Accept order" }),
      ).toBeInTheDocument(),
    );
  });

  it("shows the five that have waited longest and says there are more", () => {
    // Seven old orders still new.
    const all = many.map((o, n) =>
      n >= 20 && n < 27 ? { ...o, status: "placed" as const } : o,
    );
    renderBoard(all);
    const list = within(waitingList()!);
    expect(list.getAllByRole("row")).toHaveLength(6);
    // Longest waiting first: the oldest of the seven.
    expect(
      within(list.getAllByRole("row")[1]!).getAllByText(
        all[26]!.customer.name,
      )[0],
    ).toBeInTheDocument();
    expect(list.getByText(/More new orders are waiting/)).toBeInTheDocument();
  });
});
