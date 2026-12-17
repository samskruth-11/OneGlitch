"use server";

// The admin's sign-in and sign-out, as server actions. The steps and their
// tests are in ../sign-in.ts; this file connects them to Supabase Auth
// through the session client, which reads and writes the auth cookies.
//
// Neither action asks next-intl for the language: in Next.js 16 that reads
// `next/root-params`, which isn't available inside a Server Action (it threw
// "was used inside a Server Action", a 500, on the first real sign-in;
// BUGS 2026-12-12). So:
//   - signInAction returns where to go (`afterSignInPath(next)`, an admin
//     page on this site) and the browser navigates there with next-intl's
//     router, which keeps the language. The session cookies are already set
//     by then: they travel with this action's response.
//   - signOutAction is a plain form post (works without JavaScript); the
//     form sends the page's language as a hidden field, checked here.
// Next.js checks that a server action's request comes from this site's own
// origin, so another site can't post a sign-in or sign-out here.
import "server-only";
import { headers } from "next/headers";
import { hasLocale } from "next-intl";
import { z } from "zod";
import { clientIpFromHeaders } from "@/features/checkout/client-ip";
import { createAdminClient } from "@/lib/supabase/admin";
import { redirect } from "@/features/i18n/navigation";
import { routing } from "@/features/i18n/routing";
import { createSessionClient } from "@/lib/supabase/server";
import { SIGN_IN_PATH, afterSignInPath } from "../admin-path";
import { type SignInResult, signIn } from "../sign-in";

// `next` comes from the address bar, so it's checked like any other input:
// not a string, or longer than any admin path → treated as absent.
const nextSchema = z.string().max(2000).nullable().catch(null);

export async function signInAction(
  input: unknown,
  next: unknown,
): Promise<SignInResult> {
  const supabase = await createSessionClient();
  const ip = clientIpFromHeaders(await headers());
  const outcome = await signIn(input, {
    // Through the server-only admin client: only service_role may call it.
    allowAttempt: async (email) => {
      const { data, error } = await createAdminClient().rpc("allow_sign_in", {
        email,
        // The generated type says string; null means "no IP known" (next dev).
        client_ip: ip as string,
      });
      if (error) throw new Error(`allow_sign_in failed (${error.code})`);
      return data === true;
    },
    signInWithPassword: (values) => supabase.auth.signInWithPassword(values),
  });
  if (!outcome.ok) return outcome;
  return { ok: true, redirectTo: afterSignInPath(nextSchema.parse(next)) };
}

export async function signOutAction(form: FormData): Promise<void> {
  const supabase = await createSessionClient();
  // scope "local": this browser only; the owner stays signed in elsewhere.
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error(`sign-out: failed (${error.code ?? error.status})`);
  // Signed out or not, show the sign-in page: the cookies are cleared either
  // way (supabase-js removes the local session before calling the server).
  const locale = form.get("locale");
  redirect({
    href: SIGN_IN_PATH,
    locale: hasLocale(routing.locales, locale) ? locale : routing.defaultLocale,
  });
}
