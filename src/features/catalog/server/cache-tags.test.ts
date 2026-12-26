import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cacheTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ cacheTag }));
const { TAGS_PER_CALL, tagAll } = await import("./cache-tags");

describe("tagAll", () => {
  it("keeps every tag: calls of at most 128", () => {
    const tags = Array.from({ length: 300 }, (_, i) => `catalogue:shop-${i}`);
    tagAll(tags);
    expect(cacheTag.mock.calls.map((call) => call.length)).toEqual([
      TAGS_PER_CALL,
      TAGS_PER_CALL,
      44,
    ]);
    expect(cacheTag.mock.calls.flat()).toEqual(tags);
  });

  it("makes no call for no tags", () => {
    cacheTag.mockClear();
    tagAll([]);
    expect(cacheTag).not.toHaveBeenCalled();
  });
});
