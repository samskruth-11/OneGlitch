"use client";

// PhotoLightbox: the product form's photo, as a button that opens it large:
// a click enlarges it and shows just the picture (added 14 Dec 2026).
//
// - The thumbnail is a real button: Tab reaches it, Enter or Space opens
//   it, and its name says what it does ("See the photo larger"). The
//   picture inside it is decorative (alt=""): the name already covers it.
// - It opens a Dialog (Radix): focus moves in, Escape, the × or a click
//   outside closes it, and focus comes back to the thumbnail. The large
//   picture carries the real alt text.
// - Just the picture: as big as the screen allows (up to 768px wide and
//   70% of the screen's height), whole (`object-contain`), never cropped.
// - The dialog's pop-in is cut to nothing when "reduce motion" is on (the
//   base styles do that for every animation).
// - `next/image` makes the large picture's size from `sizes`; a picture
//   picked a moment ago is a `blob:` URL, which it shows as it is.
import type { ReactNode } from "react";
import Image from "next/image";
import { Maximize2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/cn";

type PhotoLightboxProps = {
  src: string;
  /** The large picture's alt text. */
  alt: string;
  /** The dialog's title (its accessible name). */
  title: string;
  /** The thumbnail button's name. */
  openLabel: string;
  disabled?: boolean;
  /** The thumbnail: a decorative picture filling the button. */
  children: ReactNode;
  className?: string;
};

export function PhotoLightbox({
  src,
  alt,
  title,
  openLabel,
  disabled,
  children,
  className,
}: PhotoLightboxProps) {
  return (
    <Dialog>
      <DialogTrigger
        disabled={disabled}
        aria-label={openLabel}
        className={cn(
          "group relative block cursor-zoom-in overflow-hidden disabled:cursor-default",
          className,
        )}
      >
        {children}
        <span
          aria-hidden
          className="absolute right-2 bottom-2 flex size-8 items-center justify-center rounded-full bg-card text-card-foreground shadow-float transition-transform duration-(--duration-fast) ease-standard group-hover:scale-110 group-disabled:hidden"
        >
          <Maximize2 className="size-4" />
        </span>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="relative aspect-square max-h-[70dvh] w-full overflow-hidden rounded-lg bg-muted">
          <Image
            src={src}
            alt={alt}
            fill
            sizes="(min-width: 800px) 720px, 100vw"
            className="object-contain"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
