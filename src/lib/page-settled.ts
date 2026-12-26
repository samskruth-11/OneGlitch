/** The longest wait for a quiet moment once the page has loaded. */
const IDLE_LIMIT_MS = 2000;

/**
 * Resolves once the page has loaded (its `load` event: the HTML, styles,
 * scripts and the photos that aren't lazy) and the browser has a quiet
 * moment, so after React has made the page work. For things the shopper
 * isn't waiting for, so they don't compete with what they are waiting for.
 */
export function pageSettled(): Promise<void> {
  return new Promise((resolve) => {
    const whenIdle = () => {
      // Safari has no requestIdleCallback: a short pause instead.
      if (typeof window.requestIdleCallback !== "function") {
        setTimeout(resolve, 200);
        return;
      }
      window.requestIdleCallback(() => resolve(), { timeout: IDLE_LIMIT_MS });
    };
    if (document.readyState === "complete") whenIdle();
    else window.addEventListener("load", whenIdle, { once: true });
  });
}
