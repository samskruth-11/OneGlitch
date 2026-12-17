// Signed webhooks: proof that a request came from someone who knows our
// shared secret, and that its body wasn't changed on the way.
//
// The sender (our database, migration catalogue_webhook) sends two headers:
//   x-thela-timestamp  the time it signed, in Unix seconds
//   x-thela-signature  hex HMAC-SHA256 of "<timestamp>.<raw body>" with the secret
//
// Checks, in order:
//   1. Both headers present and well formed, else "malformed".
//   2. The timestamp within TOLERANCE_SECONDS of now, else "stale": a
//      recorded request can't be replayed later (the timestamp is signed,
//      so it can't be changed either).
//   3. Our own HMAC of the same bytes equals theirs, compared in constant
//      time (timingSafeEqual), so response times don't leak how many
//      characters matched. Else "bad-signature".
import { createHmac, timingSafeEqual } from "node:crypto";

export const TIMESTAMP_HEADER = "x-thela-timestamp";
export const SIGNATURE_HEADER = "x-thela-signature";
export const TOLERANCE_SECONDS = 300;

export type SignatureCheck = "ok" | "malformed" | "stale" | "bad-signature";

/** Hex HMAC-SHA256 of "<timestamp>.<body>". */
export function sign(secret: string, timestamp: string, body: string): string {
  return createHmac("sha256", secret)
    .update(`${timestamp}.${body}`, "utf8")
    .digest("hex");
}

export function verifySignature({
  secret,
  timestamp,
  signature,
  body,
  nowSeconds = Math.floor(Date.now() / 1000),
}: {
  secret: string;
  timestamp: string | null;
  signature: string | null;
  body: string;
  nowSeconds?: number;
}): SignatureCheck {
  if (!timestamp || !/^\d{1,12}$/.test(timestamp)) return "malformed";
  if (!signature || !/^[0-9a-f]{64}$/.test(signature)) return "malformed";
  if (Math.abs(nowSeconds - Number(timestamp)) > TOLERANCE_SECONDS) {
    return "stale";
  }
  const expected = Buffer.from(sign(secret, timestamp, body), "hex");
  const received = Buffer.from(signature, "hex");
  // Same length guaranteed by the regex above (32 bytes each).
  return timingSafeEqual(expected, received) ? "ok" : "bad-signature";
}
