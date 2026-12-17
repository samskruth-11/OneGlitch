// Owner sign-in with an email and a password (DECISIONS 2026-12-12,
// "Reviewers sign in…"). One schema for the form and the server action,
// and the action's steps as a pure function tested with a fake Supabase.
//
// The steps (signIn):
//   1. Check the input with signInSchema. The browser checked it already,
//      but a server action can be called with anything.
//   2. Ask our own rate limit (allow_sign_in, in 15 minutes: 10 tries per
//      email from one IP, 30 per IP, 100 per email from everywhere; per
//      address so a stranger's wrong guesses can't lock the owner out).
//      Supabase Auth's limit alone isn't enough: it sees
//      our server's IP for every owner, so it's one bucket for everyone.
//      If the limit can't be asked, refuse ("unavailable"): failing open
//      would turn a database hiccup into unlimited guesses.
//   3. Ask Supabase Auth to sign in. On success the session client writes
//      the session cookies (server actions may set cookies).
//   4. Turn Supabase's answer into an outcome the form can show. Wrong email
//      and wrong password get the same message, so the form doesn't tell a
//      stranger which emails have accounts. Too many tries gets its own
//      message (ours, or Supabase Auth's).
// Nothing is logged but the error code: never the email or password.
import { z } from "zod";

export const signInSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter your email.")
    .max(254, "That email is too long.")
    .pipe(z.email("Enter an email like name@example.com.")),
  // Not trimmed: a space can be part of a password.
  password: z
    .string()
    .min(1, "Enter your password.")
    .max(200, "That password is too long."),
});

export type SignInInput = z.input<typeof signInSchema>;
export type SignInValues = z.output<typeof signInSchema>;

export type SignInOutcome =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid" | "wrong-credentials" | "too-many" | "unavailable";
      fieldErrors?: Partial<Record<keyof SignInValues, string>>;
    };

/** What the sign-in action answers: a refusal, or where to go next. */
export type SignInResult =
  Exclude<SignInOutcome, { ok: true }> | { ok: true; redirectTo: string };

/** What signIn needs from the outside world (fakes in tests). */
export type SignInDeps = {
  /** Our rate limit: true if this email (and IP) may try now. */
  allowAttempt(email: string): Promise<boolean>;
  signInWithPassword(values: SignInValues): Promise<{
    error: { code?: string; status?: number } | null;
  }>;
};

export async function signIn(
  input: unknown,
  auth: SignInDeps,
): Promise<SignInOutcome> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Partial<Record<keyof SignInValues, string>> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if ((field === "email" || field === "password") && !fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return { ok: false, reason: "invalid", fieldErrors };
  }

  let allowed: boolean;
  try {
    allowed = await auth.allowAttempt(parsed.data.email);
  } catch {
    console.error("sign-in: the rate limit could not be checked");
    return { ok: false, reason: "unavailable" };
  }
  if (!allowed) return { ok: false, reason: "too-many" };

  let error: { code?: string; status?: number } | null;
  try {
    ({ error } = await auth.signInWithPassword(parsed.data));
  } catch {
    console.error("sign-in: Supabase Auth could not be reached");
    return { ok: false, reason: "unavailable" };
  }
  if (!error) return { ok: true };

  // Supabase Auth's error codes (AuthApiError.code).
  if (
    error.code === "invalid_credentials" ||
    error.code === "email_not_confirmed"
  )
    return { ok: false, reason: "wrong-credentials" };
  if (error.code === "over_request_rate_limit" || error.status === 429)
    return { ok: false, reason: "too-many" };
  console.error(`sign-in: failed (${error.code ?? error.status ?? "unknown"})`);
  return { ok: false, reason: "unavailable" };
}
