// SearchField: the shop's search bar, a real field (since 14 Dec 2026:
// search on the same page, no jump to another one). Props only; ShopSearch
// owns the text.
//
// - 48px high (Button `lg`'s height), taller than other fields: it's the
//   page's main control. Otherwise Input's box: `input` border, card fill,
//   16px text.
// - `type="search"`: phones show a "search" key, screen readers say "search
//   field". The browser's own clear cross is hidden; ours is a 44px button
//   named "Clear search", which also puts the cursor back in the field.
// - Its label is visually hidden: the magnifier and the placeholder say
//   what it is to sighted shoppers, and the placeholder repeats the label
//   ("Search this shop"), so nothing is lost when it disappears on typing.
// - Escape in the field clears it (the browser does this for search fields).
import { useRef, type ComponentProps } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { MAX_QUERY_LENGTH } from "../filters";

type SearchFieldProps = Omit<
  ComponentProps<"input">,
  "type" | "value" | "onChange"
> & {
  id: string;
  label: string;
  clearLabel: string;
  value: string;
  onValueChange: (value: string) => void;
};

export function SearchField({
  id,
  label,
  clearLabel,
  value,
  onValueChange,
  className,
  ...props
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div data-slot="search-field" className={cn("relative", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={input}
        id={id}
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={MAX_QUERY_LENGTH}
        placeholder={label}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        className="h-12 pr-12 pl-12 [&::-webkit-search-cancel-button]:appearance-none"
        {...props}
      />
      {value && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={clearLabel}
          className="absolute top-1/2 right-0.5 -translate-y-1/2"
          onClick={() => {
            onValueChange("");
            input.current?.focus();
          }}
        >
          <X aria-hidden />
        </Button>
      )}
    </div>
  );
}
