"use client";

// ReloadButton: "Try again" on the offline page. The service worker shows
// that page in place of the one that failed, at the failed page's URL, so a
// full reload asks for that page again (through the worker: the network
// first). Next.js's router can't retry it: the page in the browser is the
// offline page, not the one the shopper asked for.
import { RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ReloadButton({ label }: { label: string }) {
  return (
    <Button onClick={() => window.location.reload()}>
      <RotateCw aria-hidden />
      {label}
    </Button>
  );
}
