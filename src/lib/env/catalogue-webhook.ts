import "server-only";
import { z } from "zod";

/**
 * The secret shared with the database for the catalogue webhook
 * (CATALOGUE_WEBHOOK_SECRET). Server only, never NEXT_PUBLIC_.
 *
 * Read when the webhook is called, not when the app starts: CI builds and
 * preview deployments don't have it, and the rest of the site must work
 * without it. A missing value makes the webhook answer 503 (and log it); a
 * value that's present but too short to be a real random secret stops the
 * request with an error, so a placeholder can't sneak into production.
 */
const secretSchema = z
  .string()
  .min(32, "must be at least 32 characters (a random secret)");

export function catalogueWebhookSecret(): string | undefined {
  const value = process.env.CATALOGUE_WEBHOOK_SECRET;
  if (!value) return undefined;
  const result = secretSchema.safeParse(value);
  if (!result.success) {
    throw new Error(
      `CATALOGUE_WEBHOOK_SECRET ${z.prettifyError(result.error)}`,
    );
  }
  return result.data;
}
