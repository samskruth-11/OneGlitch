// OwnersSection: the landing page's band for shop owners: what the order
// board does, "Open the order board", and a board to try.
//
// The night colours: `data-theme="dark"` on the section makes the dark
// theme's tokens apply to everything inside it (tokens.css defines them on
// that attribute, wherever it sits). So the band uses the same semantic
// classes as the rest of the page, needs no colours of its own, and the
// contrast test already covers every pair in it. It's the `card` surface,
// so in the dark theme it still stands apart from the page, with a hairline
// above and below.
//
// A Server Component: it builds the board's words here and passes them to
// TryBoard (the Client Component), so no message bundle ships for it.
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SIGN_IN_PATH } from "@/features/admin/admin-path";
import { Link } from "@/features/i18n/navigation";
import { formatPaise } from "@/lib/money";
import { SAMPLE_BOARD } from "../sample-board";
import { SAMPLE_ORDER } from "../sample-order";
import { LANDING_SECTIONS } from "../sections";
import { TryBoard, type TryBoardProps } from "./try-board";

const TITLE_ID = "owners-title";
const POINTS = ["moves", "photos", "busy"] as const;

export function OwnersSection() {
  const t = useTranslations("Home.owners");
  const board = useTranslations("AdminOrders");
  const number = SAMPLE_ORDER.number;

  const status: TryBoardProps["labels"]["status"] = {
    placed: board("status.placed"),
    confirmed: board("status.confirmed"),
    packed: board("status.packed"),
    out_for_delivery: board("status.out_for_delivery"),
    delivered: board("status.delivered"),
    cancelled: board("status.cancelled"),
  };
  const labels: TryBoardProps["labels"] = {
    title: t("boardTitle", { shop: SAMPLE_ORDER.shop.name }),
    live: t("live"),
    columns: {
      order: t("columns.order"),
      placed: t("columns.placed"),
      items: t("columns.items"),
      total: t("columns.total"),
      status: t("columns.status"),
    },
    status,
    moveTo: {
      confirmed: board("moveTo.confirmed"),
      packed: board("moveTo.packed"),
      out_for_delivery: board("moveTo.out_for_delivery"),
      delivered: board("moveTo.delivered"),
    },
    startAgain: t("startAgain"),
    announce: {
      placed: t("restarted", { number, status: status.placed }),
      confirmed: t("moved", { number, status: status.confirmed }),
      packed: t("moved", { number, status: status.packed }),
      out_for_delivery: t("moved", { number, status: status.out_for_delivery }),
      delivered: t("moved", { number, status: status.delivered }),
      cancelled: t("moved", { number, status: status.cancelled }),
    },
  };
  const rows = SAMPLE_BOARD.map((order) => ({
    number: order.number,
    numberLabel: t("orderNumber", { number: order.number }),
    placedAt: order.placedAt,
    items: order.items,
    total: formatPaise(order.paise),
    status: order.status,
  }));

  return (
    <section
      id={LANDING_SECTIONS.owners}
      aria-labelledby={TITLE_ID}
      data-theme="dark"
      className="scroll-mt-4 border-y bg-card text-card-foreground"
    >
      <Container
        width="wide"
        className="grid items-center gap-14 py-16 sm:py-24 lg:grid-cols-12 lg:py-28"
      >
        <div className="flex flex-col gap-6 lg:col-span-5">
          <h2 id={TITLE_ID} className="font-display text-display-section">
            {t("title")}
          </h2>
          <p className="text-lg text-body">{t("intro")}</p>
          <ul className="border-b">
            {POINTS.map((point) => (
              <li key={point} className="border-t py-4 text-base text-body">
                {t.rich(`points.${point}`, {
                  lead: (chunks) => (
                    <strong className="font-medium text-foreground">
                      {chunks}
                    </strong>
                  ),
                })}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 pt-2">
            <Button asChild size="lg">
              <Link href={SIGN_IN_PATH}>{t("cta")}</Link>
            </Button>
            <p className="text-sm text-muted-foreground">{t("ctaNote")}</p>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
          <p className="text-sm text-muted-foreground">
            {t("tryHint", { number })}
          </p>
          <TryBoard rows={rows} labels={labels} />
        </div>
      </Container>
    </section>
  );
}
