import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  colourTokenNames,
  resolveToken,
  themeVariables,
  typeScale,
} from "./token-catalogue";

const sample = `
:root { --paper: #fff; --ink: #111; --background: var(--paper); --foreground: var(--ink); }
[data-theme="dark"] { --background: var(--ink); }
@theme inline { --color-*: initial; --color-background: var(--background); }
@theme { --text-*: initial; --text-sm: 13px; --text-sm--line-height: 1.45;
  --text-xl: 48px; --text-xl--letter-spacing: -0.01em; }
`;

// The real file, read from the project root (where Vitest runs).
const css = readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8");

describe("themeVariables and resolveToken", () => {
  const themes = themeVariables(sample);

  it("layers the dark block over the light one", () => {
    expect(resolveToken(themes.light, "background")).toBe("#fff");
    expect(resolveToken(themes.dark, "background")).toBe("#111");
    // Not overridden in dark, so dark keeps the light value.
    expect(resolveToken(themes.dark, "foreground")).toBe("#111");
  });

  it("names a missing token instead of returning undefined", () => {
    expect(() => resolveToken(themes.light, "nope")).toThrow("--nope");
  });
});

describe("colourTokenNames", () => {
  it("lists the --color-* entries and skips the reset line", () => {
    expect(colourTokenNames(sample)).toEqual(["background"]);
  });

  it("finds all 25 semantic colours in tokens.css", () => {
    const names = colourTokenNames(css);
    expect(names).toHaveLength(25);
    expect(names.slice(0, 2)).toEqual(["background", "foreground"]);
  });

  // Six hex digits, or eight when the colour is see-through (the scrim).
  it("resolves every colour to a hex value in both themes", () => {
    const themes = themeVariables(css);
    for (const name of colourTokenNames(css)) {
      for (const theme of [themes.light, themes.dark]) {
        expect(resolveToken(theme, name)).toMatch(
          /^#[0-9a-f]{6}([0-9a-f]{2})?$/i,
        );
      }
    }
  });
});

describe("typeScale", () => {
  it("pairs each size with its line height and letter spacing", () => {
    expect(typeScale(sample)).toEqual([
      {
        name: "sm",
        size: "13px",
        lineHeight: "1.45",
        letterSpacing: undefined,
      },
      {
        name: "xl",
        size: "48px",
        lineHeight: undefined,
        letterSpacing: "-0.01em",
      },
    ]);
  });

  it("reads fluid sizes written with clamp()", () => {
    const fluid = `@theme { --text-display-hero: clamp(48px, 32px + 5vw, 104px);
  --text-display-hero--line-height: 0.95; }`;
    expect(typeScale(fluid)).toEqual([
      {
        name: "display-hero",
        size: "clamp(48px, 32px + 5vw, 104px)",
        lineHeight: "0.95",
        letterSpacing: undefined,
      },
    ]);
  });

  it("finds the 14 steps of tokens.css, fixed sizes first", () => {
    const steps = typeScale(css);
    expect(steps).toHaveLength(14);
    expect(steps[0]).toMatchObject({ name: "xs", size: "12px" });
    expect(steps[11]).toMatchObject({
      name: "display-2xl",
      size: "96px",
      letterSpacing: "-0.02em",
    });
    expect(steps.at(-1)).toMatchObject({
      name: "display-hero",
      lineHeight: "0.95",
    });
  });
});
