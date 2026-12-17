"use client";

// Keeping an open shop page's catalogue current: stock, prices, names and
// photos change on screen within a few seconds of the owner saving, without
// a reload (added 14 Dec 2026).
//
// In order:
//   1. The owner saves; the database tells our webhook route, which expires
//      the shop's cached catalogue and then sends an empty "changed" on the
//      shop's private topic (server/send-catalogue-signal.ts).
//   2. This hook hears it and waits 1 s plus a random 0–1.5 s, restarting
//      the wait on each further signal (an owner saving several products
//      in a row causes one refresh, not five). The random part spreads the
//      open pages' refreshes, which are cache misses right after an expiry,
//      instead of all landing at once; the wait also adds to the server's
//      grace period for the expiry to land (signalAfterExpiry).
//   3. Then `refresh()` (the page's router.refresh()): the server renders
//      the page again from the fresh catalogue, and React swaps in the new
//      HTML. Scroll, the open cart and the quick view are kept; the cart's
//      lines are re-priced, and a product that sold out leaves the subtotal.
//   4. A hidden tab doesn't refresh (also when it was hidden during the
//      wait): it remembers, and refreshes once when the shopper comes back
//      (no work for background tabs).
//   5. A rejoin after the connection dropped (phone locked, network lost),
//      or a join that works after a first one failed, refreshes too: a
//      signal sent meanwhile was missed. A first join that works doesn't:
//      the page was just rendered.
// What can go wrong: the connection fails or the join is refused → nothing
// changes until the next rejoin, and the page still shows what it loaded
// (as before this feature); the checkout re-checks stock and prices on the
// server anyway. A refresh that fails (offline) is Next.js's to report; the
// next signal or rejoin tries again.
import { useEffect, useEffectEvent } from "react";
import {
  type SubscribeToCatalogue,
  subscribeToCatalogue,
} from "./catalogue-channel";

/** Quiet time after the last signal before refreshing, at the least. */
export const REFRESH_DELAY_MS = 1000;
/**
 * Up to this much more, at random per page: every open page hears the
 * signal at the same moment, and the first renders after an expiry are
 * cache misses, so spreading them keeps them from all landing at once.
 */
export const REFRESH_JITTER_MS = 1500;

type Options = {
  /** The shop's topic, from catalogueTopic(slug). */
  topic: string;
  /** Renders the page again with fresh data (router.refresh()). */
  refresh: () => void;
  subscribe?: SubscribeToCatalogue;
  /** A number in [0, 1); Math.random, or a fixed one in tests. */
  random?: () => number;
};

export function useLiveCatalogue({
  topic,
  refresh,
  subscribe = subscribeToCatalogue,
  random = Math.random,
}: Options): void {
  // Always the latest refresh, without re-subscribing when it changes.
  const onRefresh = useEffectEvent(refresh);
  const pickJitter = useEffectEvent(() => random() * REFRESH_JITTER_MS);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let missedWhileHidden = false;
    // Has Realtime answered this subscription yet (joined or failed)? Any
    // successful join after the first answer is a catch-up: a first join
    // that failed and a later one that worked may have missed a signal.
    let answered = false;

    function scheduleRefresh() {
      if (document.hidden) {
        missedWhileHidden = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = undefined;
        // Hidden since the wait began: refresh when the tab is shown.
        if (document.hidden) {
          missedWhileHidden = true;
          return;
        }
        onRefresh();
      }, REFRESH_DELAY_MS + pickJitter());
    }

    function onVisibilityChange() {
      if (document.hidden || !missedWhileHidden) return;
      missedWhileHidden = false;
      scheduleRefresh();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    const unsubscribe = subscribe(topic, {
      onChanged: scheduleRefresh,
      onConnection: (connected) => {
        if (connected && answered) scheduleRefresh();
        answered = true;
      },
    });

    return () => {
      unsubscribe();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [subscribe, topic]);
}
