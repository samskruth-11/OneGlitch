import { NextIntlClientProvider } from "next-intl";
import { useCallback, useState } from "react";
import {
  expect,
  fireEvent,
  fn,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import preview from "../../../../.storybook/preview";
import { Toaster, toast } from "@/components/ui/toaster";
import messages from "@/features/i18n/messages/en.json";
import { QueryProvider } from "@/lib/query/query-provider";
import type { AdminOrder } from "../admin-order";
import {
  type BoardCursor,
  cursorKey,
  cursorSearch,
  olderCursor,
} from "../board-cursor";
import type { DeliveryStatus } from "../delivery-path";
import { SessionEnded } from "../orders-api";
import type { InitialBoard, ShopOrdersDeps } from "../shop-orders-deps";
import { manyOrders, sampleOrder, servePaidPage } from "./order-fixtures";
import { TableSkeleton } from "./board-parts";
import { OrdersBoard, type OrdersBoardProps } from "./orders-board";

// Newest paid first: Asha (sampleOrder), then Ravi, then Meera.
const orders = [
  sampleOrder,
  {
    ...sampleOrder,
    id: "1c8d3a5f-9b62-4e9b-8b62-3a5c1d0e2f34",
    paidAt: "2026-12-12T05:20:00+00:00",
    customer: { name: "Ravi Kulkarni", phone: "9123456780" },
    status: "packed" as const,
    totalPaise: 8500,
    lines: [{ name: { en: "Plum cake (500 g)" }, quantity: 1 }],
  },
  {
    ...sampleOrder,
    id: "2d9e4b60-ac73-4fac-9c73-4b6d2e1f3045",
    paidAt: "2026-12-12T05:10:00+00:00",
    customer: { name: "Meera Hegde", phone: "9988776655" },
    status: "delivered" as const,
    totalPaise: 4000,
  },
];

const openedAt = "2026-12-14T06:00:00.000Z";

const initialFor = (
  all: AdminOrder[],
  cursor: BoardCursor | null = null,
): InitialBoard => ({ cursor, data: servePaidPage(all, cursor), openedAt });

/**
 * The moves each story's fake has remembered. A story's args are built once,
 * when this file loads, so its fake lives as long as the page: "Rerun" in
 * the Interactions panel met the order already accepted by the run before
 * and failed looking for "Accept order". Emptied before every run
 * (meta.beforeEach).
 */
const rememberedMoves: Map<string, DeliveryStatus>[] = [];

/**
 * Fakes: the live channel "connects" at once; moves succeed and are
 * remembered, so a refetch shows them as the database would; pages are
 * served from `all`.
 */
function deps(
  all: AdminOrder[] = orders,
  overrides: Partial<ShopOrdersDeps> = {},
): ShopOrdersDeps {
  const saved = new Map<string, DeliveryStatus>();
  rememberedMoves.push(saved);
  return {
    fetchPage: fn(async (_shopId: string, cursor: BoardCursor | null) =>
      servePaidPage(
        all.map((o) => ({ ...o, status: saved.get(o.id) ?? o.status })),
        cursor,
      ),
    ),
    move: fn(async (orderId: string, _from: DeliveryStatus, to) => {
      saved.set(orderId, to);
      return { ok: true as const };
    }),
    subscribe: (_topic, { onConnection }) => {
      const timer = setTimeout(() => onConnection(true), 0);
      return () => clearTimeout(timer);
    },
    isOnline: () => true,
    hasSession: async () => true,
    watchSession: () => () => {},
    ...overrides,
  };
}

const href = (to: BoardCursor | null) =>
  `/admin/kesari-oven/orders${cursorSearch(to)}`;

/** The board with its page in state, as the URL holds it in the app. */
function WithPage(args: OrdersBoardProps) {
  const [cursor, setCursor] = useState(args.cursor);
  // Stable, as UrlOrdersBoard's is: the board's effects depend on it.
  const { onPage: record } = args;
  const onPage = useCallback<OrdersBoardProps["onPage"]>(
    (to, options) => {
      record(to, options);
      setCursor(to);
    },
    [record],
  );
  return <OrdersBoard {...args} cursor={cursor} onPage={onPage} />;
}

const meta = preview.meta({
  title: "Admin/OrdersBoard",
  component: OrdersBoard,
  render: WithPage,
  // Toasts live in one store for the whole page, so one story's toast
  // could otherwise satisfy the next story's check. The fakes' remembered
  // moves go too, so every run starts from the orders as written.
  beforeEach: () => {
    toast.dismiss();
    rememberedMoves.forEach((saved) => saved.clear());
  },
  parameters: { layout: "padded" },
  args: {
    shopId: "11111111-1111-4111-8111-111111111111",
    topic: "shop:11111111-1111-4111-8111-111111111111",
    cursor: null,
    href,
    onPage: fn(),
    initial: initialFor(orders),
    deps: deps(),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <QueryProvider>
          <Story />
          <Toaster />
        </QueryProvider>
      </NextIntlClientProvider>
    ),
  ],
});

export const Live = meta.story({
  play: async ({ canvas, args }) => {
    await expect(
      await canvas.findByText(/Live: new orders and changes/),
    ).toBeInTheDocument();
    // One page only: no pagination.
    await expect(canvas.queryByRole("navigation")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Accept order" }));
    // From the status the row showed (a stale row can't move it).
    await expect(args.deps!.move).toHaveBeenCalledWith(
      sampleOrder.id,
      "placed",
      "confirmed",
    );
  },
});

/** The live connection is down: "Check now", and it asks every 30 s. */
export const Offline = meta.story({
  args: {
    deps: deps(orders, {
      subscribe: (_topic, { onConnection }) => {
        const timer = setTimeout(() => onConnection(false), 0);
        return () => clearTimeout(timer);
      },
    }),
  },
});

/** The first order's row (row 1 is the header). */
const firstRow = (canvas: { getAllByRole: (role: "row") => HTMLElement[] }) =>
  within(canvas.getAllByRole("row")[1]!);

/**
 * The move shows at once (optimistic): "Accepted", with "Saving…" beside
 * it, while the database hasn't answered (here it never does).
 */
export const MoveShowsAtOnce = meta.story({
  args: {
    deps: deps(orders, { move: fn(() => new Promise<never>(() => {})) }),
  },
  play: async ({ canvas, args }) => {
    await canvas.findByText(/Live: new orders and changes/);
    await userEvent.click(canvas.getByRole("button", { name: "Accept order" }));
    const row = firstRow(canvas);
    await expect(row.getByText("Accepted")).toBeVisible();
    await expect(row.getByText("Saving…")).toBeVisible();
    // Focus stays on the button just pressed (aria-disabled, not disabled),
    // and pressing it again while saving sends nothing more.
    const next = row.getByRole("button", { name: "Mark as packed" });
    await expect(next).toHaveAttribute("aria-disabled", "true");
    await expect(next).toHaveFocus();
    await userEvent.click(next);
    await expect(args.deps!.move).toHaveBeenCalledTimes(1);
  },
});

/**
 * The cancel dialog is open on a New order when a colleague sends it out
 * for delivery; the board refetches behind the dialog. "Yes, cancel order"
 * then cancels nothing: the owner chose to cancel a new order, not one on
 * the road. A toast says the order changed.
 */
const colleague = { moved: false, ping: () => {} };
export const CancelAfterTheOrderMoved = meta.story({
  args: {
    deps: deps(orders, {
      fetchPage: fn(async (_shopId: string, cursor: BoardCursor | null) =>
        servePaidPage(
          orders.map((o) =>
            o.id === sampleOrder.id && colleague.moved
              ? { ...o, status: "out_for_delivery" as const }
              : o,
          ),
          cursor,
        ),
      ),
      subscribe: (_topic, { onChanged, onConnection }) => {
        colleague.ping = onChanged;
        const timer = setTimeout(() => onConnection(true), 0);
        return () => clearTimeout(timer);
      },
    }),
  },
  beforeEach: () => {
    colleague.moved = false;
  },
  play: async ({ canvas, canvasElement, args }) => {
    const page = within(canvasElement.ownerDocument.body);
    await canvas.findByText(/Live: new orders and changes/);
    await userEvent.click(
      firstRow(canvas).getByRole("button", { name: "Cancel order" }),
    );
    const dialog = await page.findByRole("dialog", {
      name: "Cancel this order?",
    });

    colleague.moved = true;
    colleague.ping();
    await waitFor(() =>
      expect(canvas.getAllByRole("row", { hidden: true })[1]).toHaveTextContent(
        "Out for delivery",
      ),
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Yes, cancel order" }),
    );

    await expect(args.deps!.move).not.toHaveBeenCalled();
    await expect(
      await page.findByText(/That order changed before your tap/),
    ).toBeInTheDocument();
    // Once the dialog has gone (the page is hidden from roles until then).
    await waitFor(() =>
      expect(firstRow(canvas).getByText("Out for delivery")).toBeVisible(),
    );
  },
});

/**
 * The database refused the move: it's taken back ("New" again), a toast
 * says why, and the list refetches.
 */
export const MoveRefused = meta.story({
  args: {
    deps: deps(orders, {
      move: fn(async () => ({
        ok: false as const,
        reason: "not-allowed" as const,
      })),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Accept order" }));
    const reason = await canvas.findByText(
      /already moved on, so your change was undone/,
    );
    await expect(firstRow(canvas).getByText("New")).toBeVisible();
    // The reason stays until the owner presses OK.
    const toasts = canvas.getByRole("region", { name: /Notifications/ });
    await userEvent.click(within(toasts).getByRole("button", { name: "OK" }));
    await waitFor(() => expect(reason).not.toBeInTheDocument());
  },
});

/**
 * The browser is offline: the tap changes nothing and sends nothing, now or
 * later; a toast says why (decided 15 Dec 2026).
 */
export const MoveWhileOffline = meta.story({
  args: { deps: deps(orders, { isOnline: () => false }) },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Accept order" }));
    await expect(
      await canvas.findByText(/You're offline, so nothing was changed/),
    ).toBeInTheDocument();
    await expect(firstRow(canvas).getByText("New")).toBeVisible();
    await expect(firstRow(canvas).queryByText("Saving…")).toBeNull();
    await expect(args.deps!.move).not.toHaveBeenCalled();
  },
});

/**
 * The request failed (the connection dropped on the way, or the browser
 * thought it had a network): taken back, and the toast says so.
 */
export const MoveFailed = meta.story({
  args: {
    deps: deps(orders, {
      move: fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Accept order" }));
    await expect(
      await canvas.findByText(/Couldn't save the change, so it was undone/),
    ).toBeInTheDocument();
    await expect(firstRow(canvas).getByText("New")).toBeVisible();
  },
});

const many = manyOrders(35);

/** Next from page 1: the orders paid before page 1's last one. */
const page2 = olderCursor(many.slice(0, 10))!;
/** Next from page 2. */
const page3 = olderCursor(many.slice(10, 20))!;

/**
 * 35 orders: pages of 10, newest paid first. Next shows the orders paid
 * before page 1's last one (fetched ahead), and the range follows; on page
 * 3, Newest appears; Previous from page 2 is page 1 itself.
 */
export const Pages = meta.story({
  args: { initial: initialFor(many), deps: deps(many) },
  play: async ({ canvas, args }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    await expect(nav).toHaveTextContent("Showing 1–10 of 35");
    await expect(canvas.getAllByRole("row")).toHaveLength(11);
    // Page 1: Previous is there but disabled, and there's no Newest.
    await expect(
      within(nav).getByRole("link", { name: "Previous" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      within(nav).queryByRole("link", { name: "Newest" }),
    ).toBeNull();

    await userEvent.click(within(nav).getByRole("link", { name: "Next" }));
    await expect(args.onPage).toHaveBeenCalledWith(page2, undefined);
    await expect(
      await within(nav).findByText("Showing 11–20 of 35"),
    ).toBeInTheDocument();
    await expect(
      firstRow(canvas).getByText(many[10]!.customer.name),
    ).toBeVisible();
    await expect(canvas.getAllByRole("row")[1]).toHaveAttribute(
      "aria-rowindex",
      "12",
    );
    await expect(args.deps!.fetchPage).toHaveBeenCalledWith(
      args.shopId,
      page2,
      expect.anything(), // the read's abort signal
    );

    await userEvent.click(within(nav).getByRole("link", { name: "Next" }));
    await expect(
      await within(nav).findByText("Showing 21–30 of 35"),
    ).toBeInTheDocument();
    await expect(args.onPage).toHaveBeenLastCalledWith(page3, undefined);
    await expect(
      within(nav).getByRole("link", { name: "Newest" }),
    ).toHaveAttribute("href", "/admin/kesari-oven/orders");

    // Previous from page 3: the 10 paid just after its first order.
    await userEvent.click(within(nav).getByRole("link", { name: "Previous" }));
    await expect(
      await within(nav).findByText("Showing 11–20 of 35"),
    ).toBeInTheDocument();
    // And from there, Previous is page 1.
    await userEvent.click(within(nav).getByRole("link", { name: "Previous" }));
    await expect(args.onPage).toHaveBeenLastCalledWith(null, undefined);
    await expect(
      await within(nav).findByText("Showing 1–10 of 35"),
    ).toBeInTheDocument();
  },
});

/**
 * A Previous link from an old tab, with fewer than 10 orders above it now:
 * that's page 1, so the board shows the live page in its place.
 */
export const PreviousAtTheNewest = meta.story({
  args: {
    cursor: { dir: "after", paidAt: many[5]!.paidAt!, id: many[5]!.id },
    initial: initialFor(many, {
      dir: "after",
      paidAt: many[5]!.paidAt!,
      id: many[5]!.id,
    }),
    deps: deps(many),
  },
  play: async ({ canvas, args }) => {
    await expect(args.onPage).toHaveBeenCalledWith(null, { replace: true });
    const nav = await canvas.findByRole("navigation", { name: "Pagination" });
    await expect(
      await within(nav).findByText("Showing 1–10 of 35"),
    ).toBeInTheDocument();
    // Once: the history entry is replaced, not replaced again on each render.
    await expect(args.onPage).toHaveBeenCalledTimes(1);
  },
});

/**
 * Page 2, opened directly: three orders arrived since: two new ones, and a
 * capture recorded late with an older paid time (it counts: it arrived).
 * A replaced checkout's late payment, refunded at once, doesn't. The rows
 * stay put (the page is anchored to an order, not to a row number); the
 * status line says so, with "Show newest" (page 1).
 */
export const NewOrdersWhileOnPage2 = meta.story({
  args: {
    cursor: page2,
    initial: initialFor(many, page2),
    deps: deps([
      {
        ...sampleOrder,
        id: "3e0f5c71-bd84-4a0d-8d84-5c7e3f204156",
        paidAt: "2026-12-14T06:05:00.000Z",
      },
      {
        ...sampleOrder,
        id: "4f1a6d82-ce95-4b1e-9e95-6d8f40315267",
        paidAt: "2026-12-14T06:06:00.000Z",
      },
      {
        ...sampleOrder,
        id: "5a2b7e93-df06-4c2f-8f06-7e9a51426301",
        paidAt: "2026-12-14T06:07:00.000Z",
        status: "cancelled",
        refund: "replaced",
      },
      {
        ...sampleOrder,
        id: "6b3c8fa4-e017-4d30-9017-8fab62537412",
        paidAt: "2026-12-12T05:29:00.000Z",
      },
      ...many,
    ]),
  },
  play: async ({ canvas, args }) => {
    const note = await canvas.findByText(/3 new paid orders have come in/);
    await expect(
      firstRow(canvas).getByText(many[10]!.customer.name),
    ).toBeVisible();
    await expect(
      canvas.getByRole("navigation", { name: "Pagination" }),
    ).toHaveTextContent("Showing 15–24 of 39");
    const newest = within(note).getByRole("link", { name: "Show newest" });
    // Ctrl-click (a new tab) is the browser's: the board doesn't change page.
    newest.addEventListener("click", (e) => e.preventDefault(), { once: true });
    fireEvent.click(newest, { ctrlKey: true });
    await expect(args.onPage).not.toHaveBeenCalled();
    await userEvent.click(newest);
    await expect(args.onPage).toHaveBeenCalledWith(null, undefined);
  },
});

/** Past the oldest order (an old link): say so, and offer the newest. */
const pastOldest = olderCursor(many.slice(-1))!;
export const PastTheEnd = meta.story({
  args: {
    cursor: pastOldest,
    initial: initialFor(many, pastOldest),
    deps: deps(many),
  },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("No older orders")).toBeVisible();
    await userEvent.click(
      canvas.getByRole("link", { name: "Back to newest orders" }),
    );
    await expect(args.onPage).toHaveBeenCalledWith(null, undefined);
  },
});

/**
 * Refunded orders among the live ones: a paid order the shop cancelled
 * ("Cancelled", "Refunded"), and a checkout the shopper replaced with a
 * newer one whose payment came in late ("Replaced", "By a newer checkout ·
 * refunded"; the shop never cancelled it). Neither offers a move.
 */
const refunded = [
  sampleOrder,
  {
    ...orders[1]!,
    status: "cancelled" as const,
    refund: "cancelled" as const,
  },
  {
    ...orders[2]!,
    status: "cancelled" as const,
    refund: "replaced" as const,
  },
];
export const RefundedOrders = meta.story({
  args: { initial: initialFor(refunded), deps: deps(refunded) },
  play: async ({ canvas }) => {
    await canvas.findByText(/Live: new orders and changes/);
    const [, open, cancelled, replaced] = canvas.getAllByRole("row");
    await expect(
      within(open!).getByRole("button", { name: "Accept order" }),
    ).toBeVisible();
    await expect(within(cancelled!).getByText("Cancelled")).toBeVisible();
    await expect(within(cancelled!).getByText("Refunded")).toBeVisible();
    await expect(within(cancelled!).queryByRole("button")).toBeNull();
    await expect(within(replaced!).getByText("Replaced")).toBeVisible();
    await expect(
      within(replaced!).getByText("By a newer checkout · refunded"),
    ).toBeVisible();
    await expect(within(replaced!).queryByText("Cancelled")).toBeNull();
    await expect(within(replaced!).queryByRole("button")).toBeNull();
  },
});

/** A page that couldn't be read: an error with "Try again". */
export const PageFailed = meta.story({
  args: {
    initial: initialFor(many),
    deps: deps(many, {
      fetchPage: fn(async (_shop: string, cursor: BoardCursor | null) => {
        if (cursorKey(cursor) === "newest") return servePaidPage(many, null);
        throw new Error("orders read failed (500)");
      }),
    }),
  },
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    await userEvent.click(within(nav).getByRole("link", { name: "Next" }));
    // After one quiet retry (about a second).
    const alert = await canvas.findByRole("alert", {}, { timeout: 4000 });
    await expect(alert).toHaveTextContent("Couldn't load this page of orders.");
    await expect(
      within(alert).getByRole("button", { name: "Try again" }),
    ).toBeEnabled();
  },
});

/**
 * The session ended while the board was open (signed out in another tab,
 * say): the next read is refused. The orders, with customers' names and
 * phones, are put away, and "Sign in again" leads back to this page.
 */
export const SessionEndedWhileOpen = meta.story({
  args: {
    deps: deps(orders, {
      fetchPage: fn(async () => {
        throw new SessionEnded();
      }),
    }),
  },
  play: async ({ canvas }) => {
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("You've been signed out");
    await expect(
      within(alert).getByRole("link", { name: "Sign in again" }),
    ).toHaveAttribute(
      "href",
      "/admin/login?next=%2Fadmin%2Fkesari-oven%2Forders",
    );
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.queryByText(sampleOrder.customer.name)).toBeNull();
  },
});

/**
 * Signed out in another tab while this one sat idle: no read is refused,
 * because none is made. Another tab's word (or showing this tab again)
 * makes the board check the session; it's gone, so the orders are put
 * away at once, the same way.
 */
export const SignedOutInAnotherTab = meta.story({
  args: {
    deps: (() => {
      // Signed in when the board opens; signed out 300 ms later, when the
      // other tab's word arrives. Reset on each showing, so a rerun works.
      let signedIn = true;
      return deps(orders, {
        hasSession: async () => signedIn,
        watchSession: (check) => {
          signedIn = true;
          const timer = setTimeout(() => {
            signedIn = false;
            check();
          }, 300);
          return () => clearTimeout(timer);
        },
      });
    })(),
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table")).toBeVisible();
    const alert = await canvas.findByRole("alert");
    await expect(alert).toHaveTextContent("You've been signed out");
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(canvas.queryByText(sampleOrder.customer.name)).toBeNull();
  },
});

/**
 * While the route reads the first page on the server, its Suspense
 * fallback shows the status line's outline and these rows.
 */
export const Loading = meta.story({
  render: () => <TableSkeleton label="Loading orders" />,
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Loading orders" }),
    ).toBeInTheDocument();
  },
});

export const Empty = meta.story({
  args: { initial: initialFor([]), deps: deps([]) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No paid orders yet")).toBeVisible();
  },
});

const WAITING = "New orders not on this page";

// Order 26 of 35 was paid hours ago, so it sorts on page 3; its payment
// was recorded only now, so it is still new.
const withLateOrder = many.map((order, n) =>
  n === 25
    ? {
        ...order,
        status: "placed" as const,
        customer: { name: "Lata Joshi", phone: "9000012345" },
      }
    : order,
);

/**
 * A payment recorded late. The order isn't among page 1's rows, so the
 * page lists it above the table. Accepting it there saves like any move;
 * it is no longer new, so the list (this was its only row) goes.
 */
export const PaidEarlierRecordedLate = meta.story({
  args: { initial: initialFor(withLateOrder), deps: deps(withLateOrder) },
  play: async ({ canvas, args }) => {
    const list = await canvas.findByRole("region", { name: WAITING });
    await expect(within(list).getByText("Lata Joshi")).toBeVisible();
    // The list's own table, then the page's.
    await expect(canvas.getAllByRole("table")[0]).toHaveAccessibleName(
      `${WAITING}, longest waiting first`,
    );
    await userEvent.click(
      within(list).getByRole("button", { name: "Accept order" }),
    );
    await expect(args.deps!.move).toHaveBeenCalledWith(
      withLateOrder[25]!.id,
      "placed",
      "confirmed",
    );
    await waitFor(() =>
      expect(
        canvas.queryByRole("region", { name: WAITING }),
      ).not.toBeInTheDocument(),
    );
    // The toast for the saved move (it fades in, so found, not "visible").
    await canvas.findByText("Lata Joshi's order: Accepted");
  },
});

// Seven old orders still new: more than the list shows.
const withBacklog = many.map((order, n) =>
  n >= 20 && n < 27 ? { ...order, status: "placed" as const } : order,
);

/**
 * More new orders elsewhere than the list shows: the five that have
 * waited longest, oldest first, and a line saying there are more.
 */
export const MoreNewOrdersThanListed = meta.story({
  args: { initial: initialFor(withBacklog), deps: deps(withBacklog) },
  play: async ({ canvas }) => {
    const list = within(await canvas.findByRole("region", { name: WAITING }));
    // The header row and five orders.
    await expect(list.getAllByRole("row")).toHaveLength(6);
    // Longest waiting first: the oldest of the seven.
    await expect(
      within(list.getAllByRole("row")[1]!).getByText(
        withBacklog[26]!.customer.name,
      ),
    ).toBeVisible();
    await expect(list.getByText(/More new orders are waiting/)).toBeVisible();
  },
});
