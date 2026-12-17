"use client";

// Hydration: some values exist only in the browser (a stored theme, later
// the saved cart), so the server can't render them. This hook is false on
// the server and during hydration, then true, so the server HTML and the
// browser's first render match (no hydration error) and the browser-only
// value appears right after.
//
// useSyncExternalStore is React's tool for this: it takes a separate
// snapshot for the server (`false`) and for the client (`true`), and React
// uses the server one while hydrating. Nothing ever changes, so the
// subscription does nothing.
import { useSyncExternalStore } from "react";

const subscribeNever = () => () => {};

export function useHydrated() {
  return useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
}
