"use client";

// The product form's ending: a message about the whole save (if any), then
// Cancel and the main button.
//
// - Right-aligned at the end of the form column, the main action right-most
//   (14 Dec 2026). On a phone: stacked full width, Save on top
//   (DialogFooter's pattern, `flex-col-reverse`).
// - Cancel comes first in the code, so Tab meets the buttons in the order
//   they're seen on a laptop.
// - While saving, the button says "Saving…" with a spinner that only turns
//   when motion is allowed; while a photo uploads, it waits (disabled).
import { LoaderCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Link } from "@/features/i18n/navigation";
import { cn } from "@/lib/cn";

type ProductFormActionsProps = {
  mode: "create" | "edit";
  /** A refusal that isn't about one field; shown above the buttons. */
  message: string | null;
  saving: boolean;
  /** A photo is still uploading: the product can't be saved yet. */
  waiting: boolean;
  backHref: string;
  className?: string;
};

export function ProductFormActions({
  mode,
  message,
  saving,
  waiting,
  backHref,
  className,
}: ProductFormActionsProps) {
  const t = useTranslations("AdminProducts.form");
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {message && (
        <p role="alert" className="text-sm text-destructive sm:text-right">
          {message}
        </p>
      )}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button asChild variant="ghost" size="lg">
          <Link href={backHref}>{t("cancel")}</Link>
        </Button>
        <Button type="submit" size="lg" disabled={waiting}>
          {saving && (
            <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
          )}
          {saving ? t("saving") : t(mode === "create" ? "create" : "save")}
        </Button>
      </div>
    </div>
  );
}
