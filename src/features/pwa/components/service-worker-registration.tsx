"use client";

// Registers the service worker (public/sw.js) once the page has loaded.
// Rendered by the root layout on every page; renders nothing.
//
// - Production only: in `next dev` a worker would cache files that change
//   on every save. (A worker left over from a production run on the same
//   address keeps running there until it's unregistered in DevTools.)
// - After `load`, so installing it (which downloads the offline pages and
//   their files) never competes with the page the shopper opened.
// - `updateViaCache: "none"` (the Next.js PWA guide): on every update check
//   the browser asks the server, never its HTTP cache. The default
//   ("imports") already does that for this file; "none" also covers any
//   script it imports, and says so in the code instead of relying on it.
// - A browser without workers, or a refused registration (private mode,
//   storage off), leaves the site working exactly as before; only a short
//   note goes to the console.
import { useEffect } from "react";

export function ServiceWorkerRegistration({ url }: { url: string }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register(url, { scope: "/", updateViaCache: "none" })
        .catch(() => console.warn("Service worker not registered"));
    };
    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, [url]);

  return null;
}
