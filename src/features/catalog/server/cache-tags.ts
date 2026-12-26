// Tagging a cached entry with any number of tags. One cacheTag() call takes
// at most 128; past that, Next.js drops the rest with only a console warning
// (installed docs, api-reference/functions/cacheTag.md, "Limits"). An entry
// whose tag was dropped would never be expired by it: a sitemap missing a
// shop's tag would keep that shop's old products for days. So the tags go
// in calls of 128. Call it inside a "use cache" function, as cacheTag.
import "server-only";
import { cacheTag } from "next/cache";

/** The most tags one cacheTag() call keeps. */
export const TAGS_PER_CALL = 128;

export function tagAll(tags: readonly string[]) {
  for (let from = 0; from < tags.length; from += TAGS_PER_CALL) {
    cacheTag(...tags.slice(from, from + TAGS_PER_CALL));
  }
}
