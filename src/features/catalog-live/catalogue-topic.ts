// The Realtime topic a shop's open pages listen on for "the catalogue
// changed": "catalogue:" and the shop's slug. One place, because three
// sides must agree on it: the server that sends the signal
// (server/send-catalogue-signal.ts), the browser that listens
// (catalogue-channel.ts), and the database policy that lets shoppers join
// (migration 20261214120000_catalogue_signal, which matches 'catalogue:%').
//
// The slug, not the shop's id: the catalogue webhook only knows slugs, and
// a slug is public anyway (it's in every shop link). The message on it
// carries nothing (CATALOGUE_CHANGED_EVENT with an empty payload).
import { slugSchema } from "@/features/catalog/slug";

export const CATALOGUE_TOPIC_PREFIX = "catalogue:";
export const CATALOGUE_CHANGED_EVENT = "changed";

/** "catalogue:kesari-oven". Throws on anything that isn't a slug. */
export function catalogueTopic(shopSlug: string): string {
  return CATALOGUE_TOPIC_PREFIX + slugSchema.parse(shopSlug);
}
