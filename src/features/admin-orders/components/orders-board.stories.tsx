import { NextIntlClientProvider } from "next-intl";
import { useState } from "react";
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
import type { DeliveryStatus } from "../delivery-path";
import { pageRows, pageSearch } from "../order-pages";
import { type BoardPage, type PageRequest, SessionEnded } from "../orders-api";
import type { InitialBoard, ShopOrdersDeps } from "../shop-orders-deps";
import { manyOrders, sampleOrder } from "./order-fixtures";
import { TableSkeleton } from "./board-parts";
import { OrdersBoard, type OrdersBoardProps } from "./orders-board";

const orders = [
  sampleOrder,
  {
    ...sampleOrder,
    id: "1c8d3a5f-9b62-4e9b-8b62-3a5c1d0e2f34",
    customer: { name: "Ravi Kulkarni", phone: "9123456780" },
    status: "packed" as const,
    totalPaise: 8500,
    lines: [{ name: { en: "Plum cake (500 g)" }, quantity: 1 }],
  },
  {
    ...sampleOrder,
    id: "2d9e4b60-ac73-4fac-9c73-4b6d2e1f3045",
    customer: { name: "Meera Hegde", phone: "9988776655" },
    status: "delivered" as const,
    totalPaise: 4000,
  },
];

const openedAt = "2026-12-14T06:00:00.000Z";

/** A page of `all` as the database would serve it (pin, offset, counts). */
function servePage(all: AdminOrder[], view: PageRequest): BoardPage {
  const pinned = view.asOf
    ? all.filter((o) => Date.parse(o.placedAt) <= Date.parse(view.asOf!))
    : all;
  const { from, to } = pageRows(view.page);
  return {
    orders: pinned.slice(from, to + 1),
    total: pinned.length,
    newer: all.length - pinned.length,
  };
}

const initialFor = (all: AdminOrder[], page = 1): InitialBoard => {
  const view = { page, asOf: page > 1 ? openedAt : null };
  return { view, data: servePage(all, view), openedAt };
};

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
    fetchPage: fn(async (_shopId: string, view: PageRequest) =>
      servePage(
        all.map((o) => ({ ...o, status: saved.get(o.id) ?? o.status })),
        view,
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
    ...overrides,
  };
}

const href = (page: number) => `/admin/kesari-oven/orders${pageSearch(page)}`;

/** The board with its page in state, as the URL holds it in the app. */
function WithPage(args: OrdersBoardProps) {
  const [page, setPage] = useState(args.page);
  return (
    <OrdersBoard
      {...args}
      page={page}
      onPage={(to) => {
        args.onPage(to);
        setPage(to);
      }}
    />
  );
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
    page: 1,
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
      fetchPage: fn(async (_shopId: string, view: PageRequest) =>
        servePage(
          orders.map((o) =>
            o.id === sampleOrder.id && colleague.moved
              ? { ...o, status: "out_for_delivery" as const }
              : o,
          ),
          view,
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

/**
 * 35 orders: pages of 10. "Next" shows page 2 (fetched ahead, pinned at
 * the newest order page 1 showed), and the range follows.
 */
export const Pages = meta.story({
  args: { initial: initialFor(many), deps: deps(many) },
  play: async ({ canvas, args }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    await expect(nav).toHaveTextContent("Showing 1–10 of 35");
    await expect(canvas.getAllByRole("row")).toHaveLength(11);
    await userEvent.click(within(nav).getByRole("link", { name: "Next" }));
    await expect(args.onPage).toHaveBeenCalledWith(2);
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
      { page: 2, asOf: many[0]!.placedAt },
      expect.anything(), // the read's abort signal
    );
  },
});

/**
 * Page 2, pinned: two orders came in since it opened. The rows stay put;
 * the status line says so, with "Show newest" (page 1).
 */
export const NewOrdersWhileOnPage2 = meta.story({
  args: {
    page: 2,
    initial: initialFor(many, 2),
    deps: deps([
      {
        ...sampleOrder,
        id: "3e0f5c71-bd84-4a0d-8d84-5c7e3f204156",
        placedAt: "2026-12-14T06:05:00.000Z",
      },
      {
        ...sampleOrder,
        id: "4f1a6d82-ce95-4b1e-9e95-6d8f40315267",
        placedAt: "2026-12-14T06:06:00.000Z",
      },
      ...many,
    ]),
  },
  play: async ({ canvas, args }) => {
    const note = await canvas.findByText(
      /2 new orders have come in since you opened this page/,
    );
    await expect(
      firstRow(canvas).getByText(many[10]!.customer.name),
    ).toBeVisible();
    const newest = within(note).getByRole("link", { name: "Show newest" });
    // Ctrl-click (a new tab) is the browser's: the board doesn't change page.
    newest.addEventListener("click", (e) => e.preventDefault(), { once: true });
    fireEvent.click(newest, { ctrlKey: true });
    await expect(args.onPage).not.toHaveBeenCalled();
    await userEvent.click(newest);
    await expect(args.onPage).toHaveBeenCalledWith(1);
  },
});

/** A link past the last page: say so, and offer the last page. */
export const PastTheEnd = meta.story({
  args: { page: 9, initial: initialFor(many, 9), deps: deps(many) },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByText("No orders on this page")).toBeVisible();
    await expect(
      canvas.getByText("Your orders fill 4 pages."),
    ).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("link", { name: "Go to page 4" }));
    await expect(args.onPage).toHaveBeenCalledWith(4);
  },
});

/** A page that couldn't be read: an error with "Try again". */
export const PageFailed = meta.story({
  args: {
    initial: initialFor(many),
    deps: deps(many, {
      fetchPage: fn(async (_shop: string, view: PageRequest) => {
        if (view.page === 1) return servePage(many, view);
        throw new Error("orders read failed (500)");
      }),
    }),
  },
  play: async ({ canvas }) => {
    const nav = canvas.getByRole("navigation", { name: "Pagination" });
    await userEvent.click(within(nav).getByRole("link", { name: "Page 4" }));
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
