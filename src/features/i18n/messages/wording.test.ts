import { describe, expect, it } from "vitest";
import messages from "./en.json";

/** Every string in a messages file, with its key path, for error messages. */
function strings(value: unknown, path = ""): [string, string][] {
  if (typeof value === "string") return [[path, value]];
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) =>
      strings(child, path ? `${path}.${key}` : key),
    );
  }
  return [];
}

describe("the app's words", () => {
  // The rule (11 Dec 2026): nothing a shopper sees calls the app, a shop or
  // its details a demo, made up or test mode.
  it("never call anything a demo, made up or test mode", () => {
    const flagged = strings(messages).filter(([, text]) =>
      /\bdemo\b|made[- ]up|test mode|fictional|invented/i.test(text),
    );
    expect(flagged).toEqual([]);
  });
});
