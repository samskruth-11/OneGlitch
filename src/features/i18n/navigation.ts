// Locale-aware versions of Next.js's navigation tools. Use these instead of
// next/link and next/navigation inside the app: `<Link href="/store/kesari-oven">`
// keeps the visitor in their language (adds /kn when they're browsing in
// Kannada, nothing in English).
import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
