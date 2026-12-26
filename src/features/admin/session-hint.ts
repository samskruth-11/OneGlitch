// Telling this browser's other admin tabs that the session may have ended.
//
// Signing out is a form post to the server (auth-actions.ts): the server
// clears the auth cookies, which every tab shares, but nothing tells an
// orders board open in another tab, which kept showing names, phones and
// addresses until its next read. So:
//   1. The sign-in page, where every sign-out lands, announces "signed-out"
//      on a BroadcastChannel (announceSignedOut).
//   2. An open board listens (watchForSignOut), and also checks whenever
//      its tab is shown again or its window gets focus, which covers a
//      browser without BroadcastChannel and a tab that was asleep.
//   3. The message is only a hint: the listener asks for the session itself
//      (from the shared cookies, no network) and puts the orders away only
//      if there is none. Anything can post on a channel, and a tab that
//      opens the sign-in page while signed in mustn't sign the others out.
// What can go wrong: a browser without BroadcastChannel (Safari before
// 15.4) learns at the next show or focus, not at once.

const CHANNEL = "thela-admin-session";
const SIGNED_OUT = "signed-out";

/** Tell the other tabs to check their session. Safe to call anywhere. */
export function announceSignedOut(): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(SIGNED_OUT);
  channel.close();
}

/**
 * Calls `check` when another tab announces a sign-out, when this tab is
 * shown again, and when its window gets focus. Returns the way to stop.
 */
export function watchForSignOut(check: () => void): () => void {
  const onShown = () => {
    if (document.visibilityState === "visible") check();
  };
  document.addEventListener("visibilitychange", onShown);
  window.addEventListener("focus", check);

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel(CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
      if (event.data === SIGNED_OUT) check();
    };
  }

  return () => {
    document.removeEventListener("visibilitychange", onShown);
    window.removeEventListener("focus", check);
    channel?.close();
  };
}
