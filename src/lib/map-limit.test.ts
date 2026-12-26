import { describe, expect, it } from "vitest";
import { mapLimit } from "./map-limit";

/** A task that resolves on the next tick and records how many ran at once. */
function tracker() {
  let running = 0;
  let most = 0;
  const task = async (n: number) => {
    running += 1;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 1));
    running -= 1;
    return n * 2;
  };
  return { task, most: () => most };
}

describe("mapLimit", () => {
  it("keeps the list's order and never runs more than the limit at once", async () => {
    const { task, most } = tracker();
    const items = Array.from({ length: 23 }, (_, i) => i);
    expect(await mapLimit(items, 4, task)).toEqual(items.map((n) => n * 2));
    expect(most()).toBe(4);
  });

  it("runs fewer when there are fewer items", async () => {
    const { task, most } = tracker();
    expect(await mapLimit([1, 2], 8, task)).toEqual([2, 4]);
    expect(most()).toBe(2);
    expect(await mapLimit([], 8, task)).toEqual([]);
  });

  it("rejects on the first failure and starts nothing after it", async () => {
    const started: number[] = [];
    await expect(
      mapLimit([0, 1, 2, 3, 4, 5], 1, async (n) => {
        started.push(n);
        if (n === 2) throw new Error("catalogue read failed");
        return n;
      }),
    ).rejects.toThrow("catalogue read failed");
    expect(started).toEqual([0, 1, 2]);
  });

  it("refuses a limit that isn't a whole number from 1", async () => {
    await expect(mapLimit([1], 0, async (n) => n)).rejects.toThrow(RangeError);
  });
});
