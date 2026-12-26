// Mapping over a list with at most `limit` calls in flight at once, the
// results in the list's order. For fan-outs that would otherwise start one
// request per item together (the sitemap reads every shop's catalogue):
// with many shops, Promise.all would open as many database requests at the
// same moment. The first failure rejects the whole map, as Promise.all does;
// calls already started run on, and no new ones start.
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (!Number.isInteger(limit) || limit < 1) {
    throw new RangeError("mapLimit: limit must be a whole number from 1");
  }
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  async function worker() {
    while (!failed && next < items.length) {
      const index = next++;
      try {
        results[index] = await fn(items[index]!, index);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}
