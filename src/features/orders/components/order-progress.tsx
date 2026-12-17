// OrderProgress: the order's six steps as a vertical timeline (Step 30).
//
// Each step is done (a tick in the soft clay tile, like the payment-done
// screen), in progress (a clock in muted, labelled "Confirming payment":
// only the payment step, while Razorpay's confirmation is on its way) or
// not yet (a hollow circle in the
// field-border colour, 3:1 against the card). The line down to the next step
// turns clay once that step is done. The furthest step done is the current
// one: `aria-current="step"` and medium weight. Each step's state is also
// written out for screen readers, since the tick and the colours are hidden.
import { Check, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { OrderProgress as Progress, OrderStep } from "../order-status";

type StepState = "done" | "active" | "upcoming";

type OrderProgressProps = {
  progress: Extract<Progress, { kind: "progress" }>;
  className?: string;
};

export function OrderProgress({ progress, className }: OrderProgressProps) {
  const t = useTranslations("Order");
  const { steps, current } = progress;
  const stateOf = (step: OrderStep, done: boolean): StepState =>
    done
      ? "done"
      : step === "paid" && progress.confirmingPayment
        ? "active"
        : "upcoming";

  return (
    <ol role="list" className={cn("flex flex-col", className)}>
      {steps.map(({ step, done }, index) => {
        const state = stateOf(step, done);
        const next = steps[index + 1];
        return (
          <li
            key={step}
            aria-current={step === current ? "step" : undefined}
            className="relative flex gap-3 pb-6 last:pb-0"
          >
            {next && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-7 bottom-0 left-3.5 w-0.5 -translate-x-1/2",
                  next.done ? "bg-brand" : "bg-border",
                )}
              />
            )}
            <span
              aria-hidden
              className={cn(
                "relative flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:size-4",
                state === "done" && "bg-brand-soft text-brand-soft-foreground",
                state === "active" && "bg-muted text-muted-foreground",
                state === "upcoming" && "border-2 border-input bg-card",
              )}
            >
              {state === "done" && <Check />}
              {state === "active" && <Clock />}
            </span>
            <span
              className={cn(
                "pt-0.5 text-base",
                step === current
                  ? "font-medium text-foreground"
                  : state === "upcoming"
                    ? "text-muted-foreground"
                    : "text-body",
              )}
            >
              {state === "active"
                ? t("confirmingPaymentStep")
                : t(`steps.${step}`)}
              <span className="sr-only">, {t(`stepState.${state}`)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
