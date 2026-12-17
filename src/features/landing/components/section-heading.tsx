// SectionHeading: the top of a landing page section: its title in the fluid
// section size, and a short note beside it (under it on phones), both
// sitting on the same baseline from 768px. The title's id names the
// section (aria-labelledby), so a screen reader's landmark list reads
// "Shops open now", "How an order travels".
import { cn } from "@/lib/cn";

export function SectionHeading({
  id,
  title,
  note,
  className,
}: {
  /** The heading's id, for the section's aria-labelledby. */
  id: string;
  title: string;
  note: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-4 pb-10 md:flex-row md:items-end md:justify-between md:gap-12",
        className,
      )}
    >
      <h2 id={id} className="font-display text-display-section">
        {title}
      </h2>
      <p className="max-w-md text-lg text-body">{note}</p>
    </div>
  );
}
