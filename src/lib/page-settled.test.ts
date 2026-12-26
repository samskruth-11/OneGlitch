import { afterEach, describe, expect, it, vi } from "vitest";
import { pageSettled } from "./page-settled";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function loading(state: DocumentReadyState) {
  return vi.spyOn(document, "readyState", "get").mockReturnValue(state);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("pageSettled", () => {
  it("waits for the load event, then for a quiet moment", async () => {
    let idle: (() => void) | undefined;
    vi.stubGlobal("requestIdleCallback", (callback: () => void) => {
      idle = callback;
      return 1;
    });
    loading("interactive");
    const done = vi.fn();
    void pageSettled().then(done);
    await flush();
    expect(idle).toBeUndefined();

    window.dispatchEvent(new Event("load"));
    await flush();
    expect(done).not.toHaveBeenCalled();

    idle!();
    await flush();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("pauses briefly instead where the browser has no idle callback", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", undefined);
    loading("complete");
    const done = vi.fn();
    void pageSettled().then(done);
    await vi.advanceTimersByTimeAsync(199);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledTimes(1);
  });
});
