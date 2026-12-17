// OrderJourney: "How an order travels", four numbered steps, numbered
// because it really is a sequence (pick, pay, the shop sees it, track).
// Each step has a small picture of the real app under its words, drawn
// from the same sample order as the hero's slip, so the numbers agree
// (₹215, No. 4821).
//
// A Server Component, no state. A real <ol>, so a screen reader says "1 of
// 4"; the big visible numbers repeat that and are hidden from it. The app
// pictures are pictures, not controls: aria-hidden, no buttons or links.
// Layout: one column on phones, two from 640px, four from 1024px.
import type { ReactNode } from "react";
import Image from "next/image";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Container } from "@/components/ui/container";
import { Price } from "@/features/catalog/components/price";
import { photoServedAsIs } from "@/features/catalog/product-image";
import { formatPaise } from "@/lib/money";
import { orderTotal, SAMPLE_ORDER, stepProgress } from "../sample-order";
import { LANDING_SECTIONS } from "../sections";
import { SectionHeading } from "./section-heading";

const TITLE_ID = "how-it-works-title";
const STEPS = ["pick", "pay", "shopSees", "track"] as const;
const card = "flex min-h-28 rounded-md border bg-card p-4 text-card-foreground";

export function OrderJourney({
  pickPhoto,
}: {
  /** The first item's photo URL, or null for a plain tile (stories). */
  pickPhoto: string | null;
}) {
  const t = useTranslations("Home.journey");
  const first = SAMPLE_ORDER.lines[0];
  const total = formatPaise(orderTotal(SAMPLE_ORDER.lines));
  const items = SAMPLE_ORDER.lines.reduce((n, line) => n + line.quantity, 0);

  const pictures: Record<(typeof STEPS)[number], ReactNode> = {
    pick: (
      <div className={`${card} items-center gap-3`}>
        <div className="relative size-16 shrink-0 overflow-hidden rounded-sm bg-muted">
          {pickPhoto && (
            <Image
              src={pickPhoto}
              alt=""
              fill
              sizes="64px"
              unoptimized={photoServedAsIs(pickPhoto)}
              className="object-cover"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm">{first.name}</p>
          <Price paise={first.paise} />
        </div>
        <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <Plus className="size-4" />
        </span>
      </div>
    ),
    pay: (
      <div className={`${card} flex-col justify-center gap-3`}>
        <p className="flex items-baseline justify-between">
          <span className="text-sm text-muted-foreground">
            {t("totalItems", { count: items })}
          </span>
          <span className="font-display text-display-sm">{total}</span>
        </p>
        <span className="flex h-10 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
          {t("pay", { total })}
        </span>
      </div>
    ),
    shopSees: (
      <div className={`${card} items-center justify-between gap-3`}>
        <div>
          <p className="text-sm font-medium tabular-nums">
            {t("orderNumber", { number: SAMPLE_ORDER.number })}
          </p>
          <p className="text-sm text-muted-foreground">
            {t("placedAt", { time: SAMPLE_ORDER.placedAt, total })}
          </p>
        </div>
        <Badge variant="brand-soft">{t("new")}</Badge>
      </div>
    ),
    track: (
      <div className={`${card} flex-col justify-center gap-2.5`}>
        <p className="text-sm text-muted-foreground">{t("yourOrder")}</p>
        <p className="font-display text-display-sm">{t("outForDelivery")}</p>
        <div className="relative h-0.5 bg-border">
          <div
            className="absolute inset-y-0 left-0 bg-brand"
            style={{ width: `${stepProgress("out_for_delivery") * 100}%` }}
          />
        </div>
      </div>
    ),
  };

  return (
    <section
      id={LANDING_SECTIONS.howItWorks}
      aria-labelledby={TITLE_ID}
      className="scroll-mt-4"
    >
      <Container width="wide" className="pt-10 pb-16 sm:pt-16 lg:pb-28">
        <SectionHeading id={TITLE_ID} title={t("title")} note={t("note")} />
        <ol className="grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li key={step} className="flex flex-col gap-4">
              <p className="flex items-center gap-3 border-t border-foreground pt-3.5">
                <span aria-hidden className="font-display text-display-sm">
                  {index + 1}
                </span>
                <span className="text-lg font-medium">
                  {t(`steps.${step}.title`)}
                </span>
              </p>
              <p className="text-base text-body">{t(`steps.${step}.text`)}</p>
              <div aria-hidden className="mt-auto pt-1">
                {pictures[step]}
              </div>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
