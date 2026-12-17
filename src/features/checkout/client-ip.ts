// The visitor's address, for the rate limits only (checkout and sign-in;
// never stored as typed: allow_checkout and allow_sign_in keep an HMAC).
//
// Why the header can be trusted: on Vercel, x-forwarded-for is "the public IP
// address of the client", and Vercel overwrites whatever the client sent "to
// prevent IP spoofing" (vercel.com/docs/headers/request-headers, read 10 Dec
// 2026); x-real-ip is identical. Elsewhere (next dev on the PC) there is no
// such header and the answer is null, so only the phone limit applies.
// The first entry of a list is taken in case a proxy appends its own.
//
// IPv6 is counted by network, not by address: the answer is the address's
// first 64 bits ("2001:db8:1:2::/64"). One phone or laptop on IPv6 is
// usually given a whole /64, about 18 billion billion addresses, and can
// use a new one for every request. Counted per address, the limits "per
// address" would not have limited it at all, and the per-email and
// per-phone ceilings could still be filled from one machine: the lock-out
// the per-address limits were made to stop (found in a code review,
// 15 Dec 2026). IPv4 is counted per address, as before.

/** IPv4 or IPv6 characters only, at most 45 (the longest IPv6 text form). */
const IP_PATTERN = /^[0-9A-Fa-f:.]{2,45}$/;

export function clientIpFromHeaders(headers: Headers): string | null {
  for (const name of ["x-forwarded-for", "x-real-ip"]) {
    const first = headers.get(name)?.split(",")[0]?.trim();
    if (first && IP_PATTERN.test(first)) return rateLimitAddress(first);
  }
  return null;
}

/**
 * What the limits count: an IPv4 address as it is; an IPv6 address as its
 * /64 network; an IPv4 address written inside IPv6 ("::ffff:203.0.113.7")
 * as that IPv4 address. Anything that doesn't read as IPv6 is left as typed.
 */
export function rateLimitAddress(ip: string): string {
  if (!ip.includes(":")) return ip;
  const text = ip.toLowerCase();
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(text);
  if (mapped?.[1]) return mapped[1];

  // "::" stands for as many zero groups as it takes to make eight.
  const halves = text.split("::");
  if (halves.length > 2) return ip;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return ip;
  const groups = [...head, ...Array<string>(missing).fill("0"), ...tail];
  if (!groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return ip;
  // Leading zeros dropped, so "0db8" and "db8" are one network.
  const network = groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16));
  return `${network.join(":")}::/64`;
}
