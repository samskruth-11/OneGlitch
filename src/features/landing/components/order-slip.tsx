// OrderSlip: the landing page hero's one animated moment (DECISIONS
// 2026-12-13 "Landing page"): a bill-book slip from Kesari Oven writes
// itself line by line, the PAID stamp lands, and the status track fills to
// Packed.
//
// How it plays (each time is that element's animation-delay):
//   0 ms        the slip rises in                  animate-slip-rise
//   650 ms…     each line writes, 300 ms apart     animate-write
//   1500 ms     the total appears                  animate-appear
//   1650 ms     the stamp lands                    animate-stamp
//   2150 ms     the track fills to Packed          animate-fill-x
//   2650 ms     "Packed" lights up                 animate-appear
// Pure CSS, so it plays once, from the server's HTML, before any
// JavaScript (no replay link, since 14 Dec 2026). With "reduce motion" on,
// the base styles cut durations and delays: the finished slip shows at once.
//
// A screen reader gets the caption (a sample order, paid by UPI, packed)
// and the table. The stamp and the track only repeat the caption, so
// they're hidden from it.
import type { CSSProperties } from "react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import { formatPaise } from "@/lib/money";
import {
  lineTotal,
  orderTotal,
  SAMPLE_ORDER,
  SLIP_STEPS,
  stepProgress,
} from "../sample-order";

const FIRST_LINE_MS = 650;
const LINE_GAP_MS = 300;
const TOTAL_MS = 1500;
const STAMP_MS = 1650;
const TRACK_MS = 2150;
const CURRENT_STEP_MS = 2650;

// One slip per page, so a fixed id is safe.
const CAPTION_ID = "order-slip-caption";

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

const cell = "border-b py-3";
const headCell =
  "border-b border-foreground pb-2 text-xs font-medium text-muted-foreground";

export function OrderSlip({ className }: { className?: string }) {
  const t = useTranslations("Home.slip");
  const { shop, lines, status, number } = SAMPLE_ORDER;
  const total = formatPaise(orderTotal(lines));

  return (
    <figure
      // Named by its caption explicitly: browsers would do it from the
      // <figcaption> alone, but not every assistive tool does.
      aria-labelledby={CAPTION_ID}
      className={cn(
        "relative w-full max-w-md -rotate-1 animate-slip-rise rounded-sm bg-card px-6 pt-8 pb-6 text-card-foreground shadow-overlay sm:px-7",
        className,
      )}
    >
      <figcaption id={CAPTION_ID} className="sr-only">
        {t("caption", { shop: shop.name, total })}
      </figcaption>
      <div
        aria-hidden
        className="absolute inset-x-0 -top-px h-2.5 edge-perforated"
      />

      <div aria-hidden className="flex items-start justify-between gap-3 pb-5">
        <div>
          <p className="font-display text-display-md">{shop.name}</p>
          <p className="pt-1.5 text-sm text-muted-foreground">{shop.city}</p>
        </div>
        <p className="text-right text-sm text-muted-foreground tabular-nums">
          {t("number", { number })}
          <br />
          {t("placedAt", { time: SAMPLE_ORDER.placedAt })}
        </p>
      </div>

      <table className="w-full text-base tabular-nums">
        <thead>
          <tr>
            <th scope="col" className={cn(headCell, "w-3/5 text-left")}>
              {t("item")}
            </th>
            <th scope="col" className={cn(headCell, "text-right")}>
              {t("quantity")}
            </th>
            <th scope="col" className={cn(headCell, "text-right")}>
              {t("amount")}
            </th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => {
            const start = FIRST_LINE_MS + index * LINE_GAP_MS;
            return (
              <tr key={line.name}>
                <th scope="row" className={cn(cell, "text-left font-normal")}>
                  <span className="block animate-write" style={delay(start)}>
                    {line.name}
                  </span>
                </th>
                <td className={cn(cell, "text-right text-body")}>
                  <span
                    className="block animate-write"
                    style={delay(start + 100)}
                  >
                    {t("each", {
                      quantity: line.quantity,
                      price: formatPaise(line.paise),
                    })}
                  </span>
                </td>
                <td className={cn(cell, "text-right")}>
                  <span
                    className="block animate-write"
                    style={delay(start + 170)}
                  >
                    {formatPaise(lineTotal(line))}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className="pt-3.5 text-left font-medium">
              {t("total")}
            </th>
            <td />
            <td className="pt-3.5 text-right">
              <span
                className="block animate-appear font-display text-display-md"
                style={delay(TOTAL_MS)}
              >
                {total}
              </span>
            </td>
          </tr>
        </tfoot>
      </table>

      {/* The rubber stamp: all capitals, because real stamps are. */}
      <div
        aria-hidden
        className="absolute bottom-19 left-2/5 -rotate-9 animate-stamp rounded-sm border-3 border-double border-brand px-3.5 pt-1.5 pb-1 text-center text-brand opacity-90"
        style={delay(STAMP_MS)}
      >
        <p className="text-xl leading-none font-semibold tracking-widest">
          {t("stamp")}
        </p>
        <p className="pt-0.5 text-xs font-medium">{t("stampMethod")}</p>
      </div>

      <div aria-hidden className="pt-7">
        <div className="relative mx-1.5 h-0.5 bg-border">
          <div
            className="absolute inset-y-0 left-0 origin-left animate-fill-x bg-brand"
            style={{
              ...delay(TRACK_MS),
              width: `${stepProgress(status) * 100}%`,
            }}
          />
        </div>
        <ol className="grid grid-cols-5 gap-1 pt-2.5 text-xs text-muted-foreground">
          {SLIP_STEPS.map((step, index) => (
            <li
              key={step}
              className={cn(
                index === 0 && "text-left",
                index > 0 && index < SLIP_STEPS.length - 1 && "text-center",
                index === SLIP_STEPS.length - 1 && "text-right",
                step === status &&
                  "animate-appear font-semibold text-brand-soft-foreground",
              )}
              style={step === status ? delay(CURRENT_STEP_MS) : undefined}
            >
              {t(`steps.${step}`)}
            </li>
          ))}
        </ol>
      </div>
    </figure>
  );
}
