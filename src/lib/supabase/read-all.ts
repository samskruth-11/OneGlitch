// Reading every row of a list in batches (keyset paging), instead of "the
// first N" with a cap that silently drops the rest.
//
// How it works, in order:
//   1. `readBatch(null)` reads the first batch, in the list's order (a
//      unique, never-changing column such as `id`, or a unique `slug`), at
//      most READ_BATCH rows.
//   2. Each next call passes the last row's key: the caller's query asks
//      for rows after it (`.gt(column, after).order(column).limit(n)`), so
//      the database starts at that key in its index and reads one batch.
//   3. It stops at the first batch shorter than READ_BATCH: there's nothing
//      after it. That holds only while the API's own row limit (PostgREST's
//      max-rows) is at least READ_BATCH, or a full batch would come back cut
//      short and look like the end. The project's max-rows is 1000
//      (supabase/config.jsonc `api.max_rows`; `supabase config diff` shows
//      the live project the same), and read-all.test.ts fails if that file
//      ever drops below READ_BATCH.
// What can go wrong: a batch that fails throws (the caller's error state;
// a cached read isn't cached on an error). A query whose filter doesn't
// move past the key would return the same batch for ever: if a full batch
// ends on the key it was given, it throws instead of looping. The batches
// are separate reads, not one snapshot: a row added or removed mid-read may
// be missed or not, and the next read (after its cache tag expires) sees it.

/** Rows asked for per batch: at most the project's max-rows (1000). */
export const READ_BATCH = 500;

export async function readAll<T>(
  readBatch: (after: string | null) => Promise<T[]>,
  keyOf: (row: T) => string,
): Promise<T[]> {
  const rows: T[] = [];
  let after: string | null = null;
  for (;;) {
    const batch = await readBatch(after);
    rows.push(...batch);
    const last = batch.at(-1);
    if (last === undefined || batch.length < READ_BATCH) return rows;
    const key = keyOf(last);
    if (key === after) {
      throw new Error("readAll: a batch did not move past its cursor");
    }
    after = key;
  }
}
