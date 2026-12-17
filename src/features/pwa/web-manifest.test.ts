import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_ICONS, glyphBox, appIconSvg } from "./app-icon";
import { manifestIcons, webManifest } from "./web-manifest";

const manifest = webManifest({
  name: "OneGlitch",
  description: "Online stores for small Indian shops.",
  lang: "en",
  background: "#f6f1e9",
});

describe("webManifest", () => {
  it("has what browsers need to offer installing it", () => {
    expect(manifest).toMatchObject({
      name: "OneGlitch",
      short_name: "OneGlitch",
      start_url: "/",
      scope: "/",
      display: "standalone",
    });
    const sizes = manifest.icons?.map((icon) => icon.sizes);
    expect(sizes).toContain("192x192");
    expect(sizes).toContain("512x512");
  });

  it("has a maskable icon for Android's shapes", () => {
    expect(manifestIcons()).toContainEqual({
      src: "/icons/maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    });
  });

  it("lists only icons that exist, by the path they're served at", () => {
    for (const icon of manifestIcons() ?? []) {
      expect(existsSync(`public${icon.src}`)).toBe(true);
    }
    // The Apple icon is Next.js's file convention, not a manifest icon.
    expect(manifestIcons()).toHaveLength(3);
  });
});

describe("app icons", () => {
  it("keeps a maskable glyph inside the safe circle (radius 40%)", () => {
    const size = 512;
    const { side, offset } = glyphBox(size, "maskable");
    const halfDiagonal = (side * Math.SQRT2) / 2;
    expect(halfDiagonal).toBeLessThanOrEqual(size * 0.4);
    expect(offset * 2 + side).toBe(size);
  });

  it("rounds only the 'any' icons; maskable and Apple ones are full bleed", () => {
    const svg = (shape: "any" | "maskable" | "apple") =>
      appIconSvg({ size: 100, shape, background: "#a4461e", glyph: "<g/>" });
    expect(svg("any")).toContain('rx="22"');
    expect(svg("maskable")).toContain('rx="0"');
    expect(svg("apple")).toContain('rx="0"');
  });

  it("has every icon file the list names", () => {
    for (const { file } of APP_ICONS) expect(existsSync(file)).toBe(true);
  });
});
