import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { READ_BATCH, readAll } from "./read-all";

type Row = { id: string };
const rows = (from: number, to: number): Row[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({
    id: String(from + i).padStart(4, "0"),
  }));

/** A table of `all` rows served READ_BATCH at a time after a key, like .gt().limit(). */
function table(all: Row[]) {
  return vi.fn(async (after: string | null) =>
    all.filter((r) => after === null || r.id > after).slice(0, READ_BATCH),
  );
}

describe("readAll", () => {
  it("reads every row, batch after batch, each after the last key", async () => {
    const read = table(rows(1, 1203));
    const all = await readAll(read, (r) => r.id);
    expect(all).toHaveLength(1203);
    expect(all.at(-1)!.id).toBe("1203");
    // 500, 500, then 203: a short batch is the end, no empty read after it.
    expect(read.mock.calls.map(([after]) => after)).toEqual([
      null,
      "0500",
      "1000",
    ]);
  });

  it("reads once more after a full last batch, to find the end", async () => {
    const read = table(rows(1, 1000));
    expect(await readAll(read, (r) => r.id)).toHaveLength(1000);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("an empty list is one read", async () => {
    const read = table([]);
    expect(await readAll(read, (r) => r.id)).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("throws instead of looping when a full batch doesn't move on", async () => {
    // A query that forgot its "after" filter: the same full batch each time.
    const read = vi.fn(async () => rows(1, READ_BATCH));
    await expect(readAll(read, (r) => r.id)).rejects.toThrow(
      "did not move past its cursor",
    );
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("passes a failed batch's error on", async () => {
    const read = vi.fn(async () => {
      throw new Error("products read failed (57014)");
    });
    await expect(readAll(read, (r: Row) => r.id)).rejects.toThrow("57014");
  });

  // Stopping at a short batch is right only while PostgREST hands out at
  // least READ_BATCH rows a request. The project's setting lives in
  // supabase/config.jsonc (pushed with `supabase config push`).
  it("the project's API row limit is at least the batch size", () => {
    const config = readFileSync(
      path.join(process.cwd(), "supabase", "config.jsonc"),
      "utf8",
    );
    const maxRows = /"max_rows"\s*:\s*(\d+)/.exec(config)?.[1];
    expect(maxRows).toBeDefined();
    expect(Number(maxRows)).toBeGreaterThanOrEqual(READ_BATCH);
  });
});
