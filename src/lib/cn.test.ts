import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { typeScale } from "@/styles/token-catalogue";
import { cn } from "./cn";

const css = readFileSync(join(process.cwd(), "src/styles/tokens.css"), "utf8");

describe("cn", () => {
  it("joins classes and skips false, null and undefined", () => {
    const isActive = false;
    expect(cn("px-4", isActive && "bg-primary", null, undefined, "py-2")).toBe(
      "px-4 py-2",
    );
  });

  it("accepts arrays and condition objects", () => {
    expect(
      cn(["px-4", "py-2"], { "bg-primary": true, "bg-muted": false }),
    ).toBe("px-4 py-2 bg-primary");
  });

  it.each([
    ["px-2", "px-4", "px-4"],
    ["bg-primary", "bg-brand", "bg-brand"],
    ["text-body", "text-muted-foreground", "text-muted-foreground"],
    ["rounded-sm", "rounded-full", "rounded-full"],
    ["shadow-float", "shadow-none", "shadow-none"],
    ["shadow-float", "shadow-overlay", "shadow-overlay"],
    ["ease-standard", "ease-linear", "ease-linear"],
  ])("lets the later class win: %s then %s", (first, later, expected) => {
    expect(cn(first, later)).toBe(expected);
  });

  // Every size in tokens.css, so a new size added there is checked too.
  describe.each(typeScale(css).map((step) => step.name))("text-%s", (name) => {
    it("is a size, so a colour class doesn't remove it", () => {
      expect(cn(`text-${name}`, "text-foreground")).toBe(
        `text-${name} text-foreground`,
      );
    });

    it("replaces an earlier size", () => {
      const other = name === "xs" ? "text-sm" : "text-xs";
      expect(cn(other, `text-${name}`)).toBe(`text-${name}`);
    });
  });
});
