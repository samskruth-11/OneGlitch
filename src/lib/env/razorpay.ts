import "server-only";
import { z } from "zod";

/**
 * Razorpay's API keys: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET. Server only,
 * never NEXT_PUBLIC_. The key id isn't secret (Razorpay Checkout shows it in
 * the browser), but it reaches the browser only in the server's answer when
 * a payment starts, never in the bundle. The secret never leaves the server.
 *
 * Read when a payment starts, not when the app starts: CI builds and
 * preview deployments may not have them, and the rest of the site must
 * work without them. Missing (both) → undefined, and the caller tells the
 * shopper payments are unavailable. Present but wrong → an error, so a
 * placeholder or a half-set pair can't slip through.
 *
 * Test keys only (rzp_test_…): this demo never takes real money (SPEC §9).
 * Error messages name the variable and the rule, never the value.
 */
const keysSchema = z.object({
  keyId: z
    .string({ error: "RAZORPAY_KEY_ID is missing" })
    .regex(/^rzp_test_[A-Za-z0-9]+$/, {
      error: "RAZORPAY_KEY_ID must be a test key (rzp_test_…)",
    }),
  keySecret: z
    .string({ error: "RAZORPAY_KEY_SECRET is missing" })
    .min(16, { error: "RAZORPAY_KEY_SECRET is too short to be a real key" }),
});

export type RazorpayKeys = z.infer<typeof keysSchema>;

export function razorpayKeys(
  env: Record<string, string | undefined> = process.env,
): RazorpayKeys | undefined {
  const keyId = env.RAZORPAY_KEY_ID || undefined;
  const keySecret = env.RAZORPAY_KEY_SECRET || undefined;
  if (!keyId && !keySecret) return undefined;

  const result = keysSchema.safeParse({ keyId, keySecret });
  if (!result.success) {
    throw new Error(
      result.error.issues.map((issue) => issue.message).join("; "),
    );
  }
  return result.data;
}
