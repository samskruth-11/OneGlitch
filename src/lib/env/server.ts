import "server-only";
import { z } from "zod";

/**
 * Secrets: only for code that runs on the server.
 *
 * `import "server-only"` makes the build fail if a Client Component ever
 * imports this file, so these values can't end up in browser JavaScript.
 *
 * Checked when the admin client is first created (`serverEnv()`), not when
 * this module is imported: `next build` loads route handlers to read their
 * settings, and CI builds have no secret. Checking on import broke CI as
 * soon as a route (/api/orders/[token], 12 Dec 2026) imported the admin
 * client. A missing or wrong key still fails on the first request that
 * needs it, with a message that names the variable, never its value.
 */
const serverEnvSchema = z.object({
  // Bypasses Row Level Security entirely. Never in a NEXT_PUBLIC_ variable.
  SUPABASE_SECRET_KEY: z
    .string({ error: "SUPABASE_SECRET_KEY is missing" })
    .startsWith("sb_secret_", "must be the secret key (sb_secret_...)"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let checked: ServerEnv | undefined;

export function serverEnv(
  env: Record<string, string | undefined> = process.env,
): ServerEnv {
  if (checked && env === process.env) return checked;
  const result = serverEnvSchema.safeParse({
    SUPABASE_SECRET_KEY: env.SUPABASE_SECRET_KEY,
  });
  if (!result.success) {
    throw new Error(
      "Missing or invalid server environment variables. Add them to " +
        ".env.local (and to Vercel's environment settings).\n" +
        z.prettifyError(result.error),
    );
  }
  if (env === process.env) checked = result.data;
  return result.data;
}
