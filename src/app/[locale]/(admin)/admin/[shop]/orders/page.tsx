// /admin/<shop>/orders: the shop's orders board (Step 32), newest paid
// first, in pages of 10 (`?before=` / `?after=` a paid order: keyset
// paging, board-cursor.ts).
//
// Rendering, in order:
//   1. The proxy has sent a signed-out visitor to the sign-in page.
//   2. The heading is static; the rest needs the session (request data), so
//      it streams in a Suspense boundary with table skeletons as fallback.
//      A read that fails shows error.tsx (in the admin layout).
//   3. requireShopMember checks the signed-in user runs this shop (404 if
//      not), then the page in the URL is read on the server with the
//      session client (RLS), so the board arrives filled, without a spinner.
//      A malformed cursor is page 1 (parseCursor), never an error.
//   4. In the browser, UrlOrdersBoard takes over: live updates, moves, and
//      other pages fetched from the browser as the owner pages through
//      (the URL changes without a server round trip). Its words come in
//      their own provider (`AdminOrders` only).
import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import { Suspense } from "react";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { ADMIN_HOME } from "@/features/admin/admin-path";
import { requireShopMember } from "@/features/admin/server/admin-session";
import { shopTopic } from "@/features/admin-orders/admin-order";
import { TableSkeleton } from "@/features/admin-orders/components/board-parts";
import { UrlOrdersBoard } from "@/features/admin-orders/components/url-orders-board";
import {
  AFTER_PARAM,
  BEFORE_PARAM,
  parseCursor,
} from "@/features/admin-orders/board-cursor";
import { fetchPaidPage } from "@/features/admin-orders/board-read";
import { Link } from "@/features/i18n/navigation";
import { QueryProvider } from "@/lib/query/query-provider";
import { createSessionClient } from "@/lib/supabase/server";
import { Skeleton } from "@/components/ui/skeleton";

type Props = PageProps<"/[locale]/admin/[shop]/orders">;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminOrders");
  return { title: t("title") };
}

export default function OrdersPage({ params, searchParams }: Props) {
  const t = useTranslations("AdminOrders");
  const tAdmin = useTranslations("Admin");
  return (
    <>
      <Link
        href={ADMIN_HOME}
        className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft aria-hidden className="size-4" />
        {tAdmin("yourShops")}
      </Link>
      <h1 className="mt-2 font-display text-display-md">{t("title")}</h1>
      <Suspense fallback={<BoardSkeleton label={t("loading")} />}>
        <Board params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Board({ params, searchParams }: Props) {
  const [{ shop: slug }, search] = await Promise.all([params, searchParams]);
  const shop = await requireShopMember(slug);
  // After requireShopMember: its connection() makes this a real request,
  // so reading the clock is allowed.
  const openedAt = new Date().toISOString();
  const cursor = parseCursor(search[BEFORE_PARAM], search[AFTER_PARAM]);
  const supabase = await createSessionClient();
  const [data, messages] = await Promise.all([
    fetchPaidPage(supabase, shop.id, cursor),
    getMessages(),
  ]);

  return (
    <>
      <p className="text-base text-muted-foreground">{shop.name}</p>
      <NextIntlClientProvider messages={{ AdminOrders: messages.AdminOrders }}>
        <QueryProvider>
          <div className="mt-4">
            <UrlOrdersBoard
              shopId={shop.id}
              topic={shopTopic(shop.id)}
              initial={{ cursor, data, openedAt }}
            />
          </div>
        </QueryProvider>
      </NextIntlClientProvider>
    </>
  );
}

// The board's outline while its page loads: the status line, then rows.
function BoardSkeleton({ label }: { label: string }) {
  return (
    <div className="mt-4 flex flex-col gap-6">
      <Skeleton className="h-5 w-32" />
      <TableSkeleton label={label} />
    </div>
  );
}
