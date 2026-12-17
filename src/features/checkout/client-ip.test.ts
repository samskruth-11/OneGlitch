import { describe, expect, it } from "vitest";
import { clientIpFromHeaders, rateLimitAddress } from "./client-ip";

describe("clientIpFromHeaders", () => {
  it.each([
    [{ "x-forwarded-for": "203.0.113.7" }, "203.0.113.7"],
    [{ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }, "203.0.113.7"],
    // IPv6: the network, not the address.
    [{ "x-forwarded-for": " 2001:db8::1 " }, "2001:db8:0:0::/64"],
    [{ "x-real-ip": "198.51.100.2" }, "198.51.100.2"],
    [
      { "x-forwarded-for": "not-an-ip", "x-real-ip": "198.51.100.2" },
      "198.51.100.2",
    ],
    [{ "x-forwarded-for": "<script>" }, null],
    [{ "x-forwarded-for": "1".repeat(46) }, null],
    [{}, null],
  ])("%o → %s", (values, expected) => {
    expect(clientIpFromHeaders(new Headers(values))).toBe(expected);
  });
});

describe("rateLimitAddress", () => {
  // Found in a code review: one device on IPv6 holds a whole /64
  // and can use a new address for every request.
  it("counts every address of one IPv6 /64 as the same", () => {
    const network = "2001:db8:1:2::/64";
    for (const address of [
      "2001:db8:1:2::1",
      "2001:db8:1:2:aaaa:bbbb:cccc:dddd",
      "2001:0DB8:0001:0002:0000:0000:0000:0001",
      "2001:db8:1:2:ffff::",
    ]) {
      expect(rateLimitAddress(address)).toBe(network);
    }
    expect(rateLimitAddress("2001:db8:1:3::1")).not.toBe(network);
  });

  it.each([
    ["203.0.113.7", "203.0.113.7"],
    // An IPv4 address written inside IPv6 is that IPv4 address.
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["::1", "0:0:0:0::/64"],
    ["fe80::1", "fe80:0:0:0::/64"],
    // Not IPv6 as written: left alone (it still gets hashed and counted).
    ["1:2:3", "1:2:3"],
    ["1::2::3", "1::2::3"],
    ["2001:db8:1:2:3:4:5:6:7", "2001:db8:1:2:3:4:5:6:7"],
  ])("%s → %s", (ip, expected) => {
    expect(rateLimitAddress(ip)).toBe(expected);
  });
});
