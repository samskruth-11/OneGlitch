import { afterEach, describe, expect, it, vi } from "vitest";
import { announceSignedOut, watchForSignOut } from "./session-hint";

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length) stops.pop()!();
});

function watch() {
  const check = vi.fn();
  stops.push(watchForSignOut(check));
  return check;
}

describe("watchForSignOut", () => {
  it("checks when another tab announces a sign-out", async () => {
    const check = watch();
    announceSignedOut();
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1));
  });

  it("ignores other messages on the channel", async () => {
    const check = watch();
    const other = new BroadcastChannel("thela-admin-session");
    other.postMessage("hello");
    other.close();
    // A sign-out sent after it arrives after it, in order.
    announceSignedOut();
    await vi.waitFor(() => expect(check).toHaveBeenCalledTimes(1));
  });

  it("checks when the tab is shown again and when the window gets focus", () => {
    const check = watch();
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    expect(check).toHaveBeenCalledTimes(2);
  });

  it("stops listening when stopped", async () => {
    const check = vi.fn();
    watchForSignOut(check)();
    window.dispatchEvent(new Event("focus"));
    announceSignedOut();
    // Give a message time to arrive, if one were going to.
    await new Promise((done) => setTimeout(done, 20));
    expect(check).not.toHaveBeenCalled();
  });
});
