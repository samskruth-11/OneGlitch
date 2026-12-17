"use client";

// PhotoField: the product form's photo. Pick a file, see it at once, and
// it's uploaded; the form keeps only the photo's path (`onChange`).
//
// What a pick does, in order:
//   1. The hidden file input opens from the "Add a photo" button (a real
//      button: focus ring, keyboard, screen reader name). `accept` narrows
//      the phone's picker to images.
//   2. `prepare` checks the type and size and draws a new, smaller file
//      (product-photo.ts); a problem shows as an alert and nothing changes.
//   3. The new photo shows at once with "Preparing and uploading…" over it;
//      the buttons are disabled and `onBusyChange(true)` lets the form hold
//      its Save button, so a product can't be saved without its photo.
//   4. `upload` sends it to Storage under a new name (<shop>/<uuid>.<ext>).
//      Success → `onChange(path)` and "Photo uploaded. Save the product…".
//      Failure → the previous photo comes back, with the reason.
// The photo itself is a button that opens it large (PhotoLightbox).
// "Remove photo" clears the path (the file stays in the bucket; only the
// product stops pointing at it).
//
// Preview URLs made from a file (`blob:`) hold memory until revoked. The
// photo being uploaded is kept apart (`pendingSrc`) and becomes the field's
// photo (`src`) only on success: a failed one is revoked at once, and the
// previous photo is still valid to show again. A replaced or removed `src`
// is revoked by the effect's cleanup, and so is the last one on unmount.
import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { browserPhotoTools } from "../browser-photo-tools";
import {
  PHOTO_TYPES,
  type PhotoProblem,
  type PreparedPhoto,
  photoPath,
  preparePhoto,
} from "../product-photo";
import type { UploadResult } from "../upload-photo";
import { PhotoLightbox } from "./photo-lightbox";

type Prepared = Awaited<ReturnType<typeof preparePhoto>>;

export type PhotoFieldProps = {
  shopSlug: string;
  /** The URL of the photo the product has when the form opens. */
  initialSrc: string | null;
  onChange: (path: string | null) => void;
  upload: (path: string, photo: PreparedPhoto) => Promise<UploadResult>;
  /** Checks and redraws the file; the browser's canvas by default. */
  prepare?: (file: File) => Promise<Prepared>;
  onBusyChange?: (busy: boolean) => void;
  /** A message from the form (the path was refused on save). */
  error?: string;
  /** The new file's name; random by default (tests pass a fixed one). */
  newId?: () => string;
};

type Status =
  | { kind: "idle" | "working" | "uploaded" | "removed" }
  | { kind: "problem"; problem: PhotoProblem };

const defaultPrepare = (file: File) => preparePhoto(file, browserPhotoTools);

export function PhotoField({
  shopSlug,
  initialSrc,
  onChange,
  upload,
  prepare = defaultPrepare,
  onBusyChange,
  error,
  newId = () => crypto.randomUUID(),
}: PhotoFieldProps) {
  const t = useTranslations("AdminProducts.photo");
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [src, setSrc] = useState(initialSrc);
  const [pendingSrc, setPendingSrc] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const working = status.kind === "working";
  const shown = pendingSrc ?? src;

  useEffect(() => {
    if (!src?.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(src);
  }, [src]);

  async function pick(file: File) {
    setStatus({ kind: "working" });
    onBusyChange?.(true);
    try {
      const prepared = await prepare(file);
      if (!prepared.ok) {
        setStatus({ kind: "problem", problem: prepared.problem });
        return;
      }
      const { photo } = prepared;
      const preview = URL.createObjectURL(photo.blob);
      setPendingSrc(preview);
      const path = photoPath(shopSlug, photo.type, newId());
      const result = await upload(path, photo);
      setPendingSrc(null);
      if (!result.ok) {
        URL.revokeObjectURL(preview);
        setStatus({ kind: "problem", problem: result.problem });
        return;
      }
      setSrc(preview);
      onChange(path);
      setStatus({ kind: "uploaded" });
    } finally {
      onBusyChange?.(false);
    }
  }

  function remove() {
    setSrc(null);
    onChange(null);
    setStatus({ kind: "removed" });
  }

  const message =
    status.kind === "problem"
      ? t(`problem.${status.problem}`)
      : (error ?? null);

  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-hint`}
      className="flex flex-col gap-2"
    >
      <p id={`${id}-label`} className="text-sm font-medium text-foreground">
        {t("label")}
      </p>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {t("hint")}
      </p>
      <input
        ref={input}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        tabIndex={-1}
        aria-hidden
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so picking the same file again still fires a change.
          event.target.value = "";
          if (file) void pick(file);
        }}
      />

      <div className="flex flex-wrap items-end gap-4">
        {shown ? (
          <PhotoLightbox
            src={shown}
            alt={t("alt")}
            title={t("label")}
            openLabel={t("enlarge")}
            disabled={working}
            className="size-40 rounded-md border bg-muted"
          >
            <Image
              src={shown}
              alt=""
              fill
              sizes="160px"
              className={cn("object-cover", working && "opacity-50")}
            />
            {working && (
              <LoaderCircle
                aria-hidden
                className="absolute inset-0 m-auto size-8 text-foreground motion-safe:animate-spin"
              />
            )}
          </PhotoLightbox>
        ) : (
          <button
            type="button"
            disabled={working}
            onClick={() => input.current?.click()}
            className="flex size-40 flex-col items-center justify-center gap-2 rounded-md border-2 border-dashed border-input bg-muted text-sm font-medium text-muted-foreground transition-colors duration-(--duration-fast) ease-standard hover:border-primary hover:text-foreground disabled:opacity-50"
          >
            {working ? (
              <LoaderCircle
                aria-hidden
                className="size-8 motion-safe:animate-spin"
              />
            ) : (
              <ImagePlus aria-hidden className="size-8" />
            )}
            {t("add")}
          </button>
        )}

        {shown && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={working}
              onClick={() => input.current?.click()}
            >
              <ImagePlus aria-hidden />
              {t("change")}
            </Button>
            <Button variant="ghost" disabled={working} onClick={remove}>
              <Trash2 aria-hidden />
              {t("remove")}
            </Button>
          </div>
        )}
      </div>

      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          {status.kind === "working" ||
          status.kind === "uploaded" ||
          status.kind === "removed"
            ? t(status.kind)
            : null}
        </p>
      )}
    </div>
  );
}
