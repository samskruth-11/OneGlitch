"use client";

// Mounted once in the shop layout (store/[shop]/layout.tsx), so every page
// under a shop (the shop, a category, a product, the quick view, search,
// checkout) stays current while it's open. Renders nothing: the refreshed
// page is the visible part. The steps and what can go wrong are in
// ../use-live-catalogue.ts.
import { useRouter } from "next/navigation";
import { useLiveCatalogue } from "../use-live-catalogue";

type Props = {
  /** The shop's Realtime topic, from catalogueTopic(slug) on the server. */
  topic: string;
};

export function LiveCatalogue({ topic }: Props) {
  const router = useRouter();
  useLiveCatalogue({ topic, refresh: () => router.refresh() });
  return null;
}
