import { describe, expect, it } from "vitest";
import {
  photoServedAsIs,
  productImagesBaseUrl,
  productImageUrl,
} from "./product-image";

const SUPABASE = "https://abcdefgh.supabase.co";

describe("productImageUrl", () => {
  it("builds the public URL of a photo in the bucket", () => {
    expect(productImageUrl(SUPABASE, "kesari-oven/ladi-pav-6.avif")).toBe(
      "https://abcdefgh.supabase.co/storage/v1/object/public/product-images/kesari-oven/ladi-pav-6.avif",
    );
  });

  it("returns null when the product has no photo", () => {
    expect(productImageUrl(SUPABASE, null)).toBeNull();
    expect(productImageUrl(SUPABASE, "")).toBeNull();
  });

  it.each([
    ["a parent folder", "shop/../../secret.avif"],
    ["the current folder", "./shop/photo.avif"],
    ["an empty segment", "shop//photo.avif"],
    ["a leading slash", "/shop/photo.avif"],
  ])("refuses a path with %s", (_, path) => {
    expect(productImageUrl(SUPABASE, path)).toBeNull();
  });

  it("encodes characters that would change the URL's meaning", () => {
    const url = productImageUrl(SUPABASE, "shop/ladi pav?#1.avif");
    expect(url).toBe(
      `${productImagesBaseUrl(SUPABASE)}shop/ladi%20pav%3F%231.avif`,
    );
    // Still inside the bucket once a URL parser reads it.
    expect(new URL(url!).pathname).toBe(
      "/storage/v1/object/public/product-images/shop/ladi%20pav%3F%231.avif",
    );
  });
});

describe("photoServedAsIs", () => {
  it("serves an AVIF photo straight from Storage", () => {
    expect(
      photoServedAsIs(productImageUrl(SUPABASE, "kesari-oven/ladi-pav-6.avif")),
    ).toBe(true);
    expect(photoServedAsIs(`${productImagesBaseUrl(SUPABASE)}a/B.AVIF`)).toBe(
      true,
    );
  });

  it("sends the other types through the image optimiser", () => {
    for (const path of ["s/a.webp", "s/a.jpg", "s/a.jpeg", "s/a.png"]) {
      expect(photoServedAsIs(productImageUrl(SUPABASE, path))).toBe(false);
    }
  });

  it("goes by the file's name, not a query or fragment", () => {
    expect(photoServedAsIs("https://x.test/a.webp?f=.avif")).toBe(false);
    expect(photoServedAsIs("https://x.test/a.webp#.avif")).toBe(false);
  });

  it("reads a path on our own site too", () => {
    expect(photoServedAsIs("/photos/a.avif")).toBe(true);
    expect(photoServedAsIs("/icons/icon-192.png")).toBe(false);
  });

  it("is false with no photo or an address that can't be read", () => {
    expect(photoServedAsIs(null)).toBe(false);
    expect(photoServedAsIs("http://[bad/a.avif")).toBe(false);
  });
});

describe("productImagesBaseUrl", () => {
  it("ignores a trailing slash or path on the Supabase URL", () => {
    expect(productImagesBaseUrl(`${SUPABASE}/`)).toBe(
      "https://abcdefgh.supabase.co/storage/v1/object/public/product-images/",
    );
  });
});
