import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveToken, themeVariables } from "@/styles/token-catalogue";
import { EMAIL_COLOURS, esc, istDateTime } from "./email-parts";

describe("EMAIL_COLOURS", () => {
  // Email apps can't read CSS variables, so the email carries plain hex
  // values. This keeps them equal to the light theme's tokens.
  it("matches the light theme in tokens.css", () => {
    const tokens = themeVariables(
      readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8"),
    ).light;
    for (const [name, value] of Object.entries(EMAIL_COLOURS)) {
      expect(value, name).toBe(resolveToken(tokens, name));
    }
  });
});

describe("esc", () => {
  it("turns the five HTML characters into entities", () => {
    expect(esc(`<a href="x">Rao's & co</a>`)).toBe(
      "&lt;a href=&quot;x&quot;&gt;Rao&#39;s &amp; co&lt;/a&gt;",
    );
  });
});

describe("istDateTime", () => {
  it("shows a UTC time in India's time, marked IST", () => {
    // 18:45 UTC is 00:15 the next day in India.
    expect(istDateTime("2026-12-24T18:45:00Z")).toMatch(
      /25 Dec 2026, 12:15\s?am IST/,
    );
  });
});
