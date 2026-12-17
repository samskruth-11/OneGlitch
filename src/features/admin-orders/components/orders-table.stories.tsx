import { NextIntlClientProvider } from "next-intl";
import { expect, fn, userEvent, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import {
  longAddressOrder,
  manyItemsOrder,
  manyOrders,
  sampleOrder,
} from "./order-fixtures";
import { OrdersTable } from "./orders-table";

type Canvas = ReturnType<typeof within>;

const meta = preview.meta({
  title: "Admin/OrdersTable",
  component: OrdersTable,
  parameters: { layout: "padded" },
  // Page 3 of 10,003 orders.
  args: {
    orders: manyOrders(10, 20),
    firstOnPage: 20,
    total: 10_003,
    moving: {},
    onMove: fn(),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <Story />
      </NextIntlClientProvider>
    ),
  ],
});

/**
 * Laptop width: one page of 10 rows. A screen reader hears where the page
 * sits in the whole list: page 3's first row is row 22 of 10,004.
 */
export const Laptop = meta.story({
  globals: { viewport: { value: "desktop" } },
  play: async ({ canvas, args }) => {
    const table = canvas.getByRole("table", {
      name: "Paid orders, newest first",
    });
    await expect(table).toHaveAttribute("aria-rowcount", "10004");
    const rows = within(table).getAllByRole("row");
    await expect(rows).toHaveLength(11);
    await expect(rows[1]).toHaveAttribute("aria-rowindex", "22");
    await expect(rows[10]).toHaveAttribute("aria-rowindex", "31");
    await userEvent.click(
      within(rows[1]!).getByRole("button", { name: "Accept order" }),
    );
    await expect(args.onMove).toHaveBeenCalledWith(
      args.orders[0],
      "confirmed",
      "placed",
    );
  },
});

/** Tablet width: "Deliver to" folds under the customer. */
export const Tablet = meta.story({
  globals: { viewport: { value: "tablet" } },
});

/** Phone width: the cells stack, like a card. */
export const Phone = meta.story({
  globals: { viewport: { value: "mobile2" } },
});

/**
 * A long address is shown whole and the row grows (it used to be cut
 * to 2 lines on a tablet and 4 on a laptop, with no way to read the rest,
 * and it's where the owner delivers). Checked at each width: the visible
 * copy isn't clipped and its last line is on screen.
 */
const wholeAddress = async ({ canvas }: { canvas: Canvas }) => {
  const shown = canvas
    .getAllByText(/Flat 304, Third Floor, B Wing/)
    .filter((element: HTMLElement) => element.checkVisibility());
  await expect(shown).toHaveLength(1);
  const address = shown[0]!;
  await expect(address).toHaveTextContent(
    "Leave with the security guard if nobody answers",
  );
  // Clipped text is taller inside than its box.
  await expect(address.scrollHeight).toBeLessThanOrEqual(
    address.clientHeight + 1,
  );
};
const longAddressArgs = {
  orders: [longAddressOrder, ...manyOrders(2, 1)],
  firstOnPage: 0,
  total: 3,
};

export const LongAddressLaptop = meta.story({
  args: longAddressArgs,
  globals: { viewport: { value: "desktop" } },
  play: wholeAddress,
});

export const LongAddressTablet = meta.story({
  args: longAddressArgs,
  globals: { viewport: { value: "tablet" } },
  play: wholeAddress,
});

export const LongAddressPhone = meta.story({
  args: longAddressArgs,
  globals: { viewport: { value: "mobile2" } },
  play: wholeAddress,
});

/**
 * Every item of an order is listed and the row grows (before,
 * three were shown and the rest counted, "+ 9 more items", with no way
 * to open them, so a long order could be packed short). Checked at the
 * widest and narrowest layouts: twelve lines, the last one on screen.
 */
const everyItem = async ({ canvas }: { canvas: Canvas }) => {
  const row = canvas.getAllByRole("row")[1]!;
  const items = within(row).getAllByRole("listitem");
  await expect(items).toHaveLength(12);
  await expect(items[11]).toHaveTextContent("4 × Whole wheat bread");
  await expect(items[11]).toBeVisible();
  await expect(canvas.queryByText(/more item/)).not.toBeInTheDocument();
};
const manyItemsArgs = {
  orders: [manyItemsOrder, ...manyOrders(2, 1)],
  firstOnPage: 0,
  total: 3,
};

export const ManyItemsLaptop = meta.story({
  args: manyItemsArgs,
  globals: { viewport: { value: "desktop" } },
  play: everyItem,
});

export const ManyItemsPhone = meta.story({
  args: manyItemsArgs,
  globals: { viewport: { value: "mobile2" } },
  play: everyItem,
});

/** The next page is loading: these rows stay, with a bar on top, busy. */
export const LoadingNext = meta.story({
  args: { loadingNext: true },
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("table")).toHaveAttribute(
      "aria-busy",
      "true",
    );
    // These rows are about to be replaced: their buttons do nothing.
    const accept = canvas.getAllByRole("button", { name: "Accept order" })[0]!;
    await expect(accept).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(accept);
    await expect(args.onMove).not.toHaveBeenCalled();
  },
});

/**
 * A move on its way: the row already shows the new status, with
 * "Saving…" beside it, and its buttons are aria-disabled (they keep
 * keyboard focus and ignore presses).
 */
export const Saving = meta.story({
  args: {
    orders: [{ ...sampleOrder, status: "confirmed" }, ...manyOrders(3, 1)],
    firstOnPage: 0,
    total: 4,
    moving: { [sampleOrder.id]: "confirmed" },
  },
  play: async ({ canvas }) => {
    const row = canvas.getAllByRole("row")[1]!;
    await expect(within(row).getByText("Accepted")).toBeVisible();
    await expect(within(row).getByText("Saving…")).toBeVisible();
    await expect(
      within(row).getByRole("button", { name: "Mark as packed" }),
    ).toHaveAttribute("aria-disabled", "true");
  },
});
