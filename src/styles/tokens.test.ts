// Reads the real tokens.css and checks every foreground/background pair the
// design uses, in both themes. tokens.css stays the only place colours are
// written: this test parses it instead of keeping a second copy.
//
// How: token-catalogue.ts collects each theme's variables (dark layered over
// light) and follows `var(--x)` to a hex value; this file compares the pairs
// with WCAG AA minimums.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AA_NON_TEXT, AA_TEXT, contrastRatio } from "@/lib/contrast";
import { resolveToken as resolve, themeVariables } from "./token-catalogue";

// Path from the project root: Vitest runs there, and under jsdom
// `import.meta.url` isn't a file URL.
const css = readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8");
const themes = themeVariables(css);

// [text or UI part, what it sits on, minimum ratio]
const pairs: [string, string, number][] = [
  ["foreground", "background", AA_TEXT],
  ["body", "background", AA_TEXT],
  ["muted-foreground", "background", AA_TEXT],
  ["destructive", "background", AA_TEXT],
  ["destructive", "popover", AA_TEXT], // "Cancel order" in a menu
  ["foreground", "card", AA_TEXT],
  ["body", "card", AA_TEXT],
  ["muted-foreground", "card", AA_TEXT],
  ["card-foreground", "card", AA_TEXT],
  ["popover-foreground", "popover", AA_TEXT],
  ["muted-foreground", "popover", AA_TEXT],
  ["primary-foreground", "primary", AA_TEXT],
  ["secondary-foreground", "secondary", AA_TEXT],
  ["muted-foreground", "muted", AA_TEXT],
  ["accent-foreground", "accent", AA_TEXT],
  ["brand-foreground", "brand", AA_TEXT],
  ["brand-soft-foreground", "brand-soft", AA_TEXT],
  ["destructive-foreground", "destructive", AA_TEXT],
  ["brand", "background", AA_NON_TEXT],
  ["ring", "background", AA_NON_TEXT],
  ["ring", "card", AA_NON_TEXT],
  // Field borders show where to type, so they count as UI parts.
  ["input", "background", AA_NON_TEXT],
  ["input", "card", AA_NON_TEXT],
  ["input", "popover", AA_NON_TEXT],
];

describe.each(Object.entries(themes))("%s theme", (_theme, vars) => {
  it.each(pairs)("%s on %s reaches %s:1", (fg, bg, min) => {
    const ratio = contrastRatio(resolve(vars, fg), resolve(vars, bg));
    expect(
      ratio,
      `${fg} on ${bg}: ${ratio.toFixed(2)}:1`,
    ).toBeGreaterThanOrEqual(min);
  });
});
