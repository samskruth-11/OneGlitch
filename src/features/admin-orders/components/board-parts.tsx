"use client";

// The orders board's smaller pieces, from props only (OrdersBoard wires
// them): the status line above the table, the states that replace the
// table (a page that failed, the session ended, a link past the oldest order,
// the loading outline), and a link the board handles itself.
import { AlertCircle, Inbox, LogIn } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { cn } from "@/lib/cn";
import { isPlainClick } from "../plain-click";
import type { Connection } from "../use-shop-orders";

/**
 * A link to another page of the board: a real link (new tab, copy), and a
 * plain click shows the page in place (`onGo`).
 */
export function PageLink({
  onGo,
  ...props
}: ComponentProps<"a"> & { href: string; onGo: () => void }) {
  return (
    <a
      {...props}
      onClick={(event) => {
        if (!isPlainClick(event)) return;
        event.preventDefault();
        onGo();
      }}
    />
  );
}

export type BoardStatusProps = {
  connection: Connection;
  updateFailed: boolean;
  checking: boolean;
  onCheckNow: () => void;
  /** Orders that came in since the owner left page 1 (0 on page 1). */
  newer: number;
  newestHref: string;
  onShowNewest: () => void;
  /** New orders this page doesn't show are listed under the status line. */
  waitingElsewhere: boolean;
};

/**
 * How fresh the page is: "Connecting…", "Live…", or "Not connected.
 * Checking every 30 seconds." with "Check now"; "Couldn't check for new
 * orders." when a refetch failed; on a later page, how many orders came
 * in since, with "Show newest"; and, for screen readers, that new orders
 * are listed above the table. A polite live region.
 */
export function BoardStatus(props: BoardStatusProps) {
  const t = useTranslations("AdminOrders");
  const { connection, updateFailed, checking, newer } = props;
  return (
    <div
      role="status"
      className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 text-sm"
    >
      {updateFailed ? (
        <p className="flex items-center gap-2 text-destructive">
          <AlertCircle aria-hidden className="size-4 shrink-0" />
          {t("updateFailed")}
        </p>
      ) : (
        <p className="flex items-center gap-2 text-muted-foreground">
          <span
            aria-hidden
            className={cn(
              "size-2 shrink-0 rounded-full",
              connection === "live"
                ? "bg-brand"
                : "border border-input bg-transparent",
            )}
          />
          {t(connection)}
        </p>
      )}
      {(updateFailed || connection === "offline") && (
        <Button
          variant="outline"
          onClick={props.onCheckNow}
          disabled={checking}
        >
          {checking ? t("checking") : t("checkNow")}
        </Button>
      )}
      {newer > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-foreground">
          {t("newer", { count: newer })}
          <PageLink
            href={props.newestHref}
            onGo={props.onShowNewest}
            className="rounded-sm font-medium underline underline-offset-4 hover:decoration-2"
          >
            {t("showNewest")}
          </PageLink>
        </p>
      )}
      {/* The list itself (WaitingOrders) isn't a live region: this line,
          for screen readers only, is how its arrival is announced. */}
      {props.waitingElsewhere && (
        <p className="sr-only">{t("waiting.announce")}</p>
      )}
    </div>
  );
}

/** This page never loaded: say so, with "Try again". */
export function PageFailed({
  checking,
  onRetry,
}: {
  checking: boolean;
  onRetry: () => void;
}) {
  const t = useTranslations("AdminOrders");
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-3 rounded-lg border px-5 py-10 text-sm"
    >
      <p className="flex items-center gap-2 text-destructive">
        <AlertCircle aria-hidden className="size-4 shrink-0" />
        {t("loadFailed")}
      </p>
      <Button variant="outline" onClick={onRetry} disabled={checking}>
        {t("tryAgain")}
      </Button>
    </div>
  );
}

/**
 * The session ended while the board was open: the orders are put away
 * (they carry customers' names, phones and addresses) and this takes their
 * place. A plain link, so the browser loads the sign-in page afresh; after
 * signing in the owner comes back to `returnTo`. Not an automatic redirect:
 * if the browser and the server ever disagreed about the session, that
 * would bounce between the two pages for ever.
 */
export function SignedOut({ returnTo }: { returnTo: string }) {
  const t = useTranslations("AdminOrders");
  return (
    <div role="alert">
      <EmptyState
        icon={<LogIn />}
        title={t("signedOutTitle")}
        description={t("signedOutDescription")}
        action={
          <Button asChild>
            <a href={`${SIGN_IN_PATH}?next=${encodeURIComponent(returnTo)}`}>
              {t("signInAgain")}
            </a>
          </Button>
        }
      />
    </div>
  );
}

/**
 * A link past the oldest order (an old or hand-edited link): say so, and
 * offer the newest orders.
 */
export function PastTheEnd({ href, onGo }: { href: string; onGo: () => void }) {
  const t = useTranslations("AdminOrders");
  return (
    <EmptyState
      icon={<Inbox />}
      title={t("pastEndTitle")}
      description={t("pastEndDescription")}
      action={
        <Button asChild variant="outline">
          <PageLink href={href} onGo={onGo}>
            {t("backToNewest")}
          </PageLink>
        </Button>
      }
    />
  );
}

/** A page's worth of row outlines while its orders load. */
export function TableSkeleton({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-label={label}
      className="flex flex-col gap-px overflow-hidden rounded-lg border"
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-32 rounded-none" />
      ))}
    </div>
  );
}
