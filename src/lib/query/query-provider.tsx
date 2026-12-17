"use client";

// TanStack Query's cache for the part of the page under it (DECISIONS
// 2026-12-11: live order status). Server Components fetch on the server; this
// is only for data the browser keeps fresh after the page has loaded: the
// order page's status now, the admin's lists in Day 6.
//
// One QueryClient per mount (useState), never a module-level one: on the
// server a shared client would mix one visitor's data into another's render.
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
