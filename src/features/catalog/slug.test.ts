import { describe, expect, it } from "vitest";
import { parseSlug, slugify } from "./slug";

describe("slugify", () => {
  it.each([
    ["Ladi pav (6 pcs)", "ladi-pav-6-pcs"],
    ["  Black Forest   500g ", "black-forest-500g"],
    ["Crème brûlée", "creme-brulee"],
    ["Salt & pepper", "salt-and-pepper"],
    ["Toor dal — 1 kg", "toor-dal-1-kg"],
    ["ಕೇಸರಿ", ""],
    ["", ""],
  ])("%s → %s", (name, slug) => {
    expect(slugify(name)).toBe(slug);
  });

  it("keeps whole words within 60 characters", () => {
    const slug = slugify(`${"word ".repeat(20)}end`);
    expect(slug.length).toBeLessThanOrEqual(60);
    expect(slug.endsWith("-word")).toBe(true);
  });

  it("cuts a single word that is too long", () => {
    expect(slugify("a".repeat(70))).toBe("a".repeat(60));
  });

  it("always gives a slug parseSlug accepts, or nothing", () => {
    for (const name of ["Rose garland!!", "--x--", "Ünïcödé 9", "a  -  b"]) {
      const slug = slugify(name);
      expect(slug === "" || parseSlug(slug) === slug).toBe(true);
    }
  });
});

describe("parseSlug", () => {
  it.each(["kesari-oven", "a", "shop-2", "a1-b2-c3"])("accepts %s", (slug) => {
    expect(parseSlug(slug)).toBe(slug);
  });

  it.each([
    ["an empty string", ""],
    ["capitals", "Kesari-Oven"],
    ["a leading hyphen", "-oven"],
    ["a trailing hyphen", "oven-"],
    ["two hyphens in a row", "kesari--oven"],
    ["a space", "kesari oven"],
    ["a path", "../admin"],
    ["an encoded character", "kesari%20oven"],
    ["non-Latin letters", "ಕೇಸರಿ"],
  ])("refuses %s", (_, slug) => {
    expect(parseSlug(slug)).toBeNull();
  });

  it("allows 60 characters and refuses 61", () => {
    expect(parseSlug("a".repeat(60))).toBe("a".repeat(60));
    expect(parseSlug("a".repeat(61))).toBeNull();
  });

  it("refuses values that aren't strings", () => {
    expect(parseSlug(undefined)).toBeNull();
    expect(parseSlug(["kesari-oven"])).toBeNull();
  });
});
