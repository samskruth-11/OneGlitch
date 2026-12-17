import { describe, expect, it, vi } from "vitest";
import {
  MAX_PHOTO_BYTES,
  MAX_SOURCE_BYTES,
  type DecodedImage,
  type PhotoTools,
  fitWithin,
  photoPath,
  preparePhoto,
  uploadProblem,
} from "./product-photo";

const KB = 1024;

/** A file of this type and size (the bytes don't matter to the fakes). */
const file = (type: string, size = 200 * KB) =>
  new Blob([new Uint8Array(size)], { type });

/**
 * Fake tools: a 4000 × 3000 photo; encode answers from `sizes` by
 * "type@quality", and gives a PNG when asked for WebP if `noWebp`.
 */
function fakeTools({
  width = 4000,
  height = 3000,
  sizes = {} as Record<string, number>,
  noWebp = false,
  decodeFails = false,
} = {}) {
  const release = vi.fn();
  const tools = {
    decode: vi.fn(async (): Promise<DecodedImage> => {
      if (decodeFails) throw new Error("not an image");
      return { width, height, release };
    }),
    encode: vi.fn(async (_image, _size, type: string, quality: number) => {
      const made = noWebp && type === "image/webp" ? "image/png" : type;
      return file(made, sizes[`${type}@${quality}`] ?? 300 * KB);
    }),
  } satisfies PhotoTools<DecodedImage>;
  return { tools, release };
}

describe("fitWithin", () => {
  it.each([
    [4000, 3000, 1600, 1200],
    [3000, 4000, 1200, 1600],
    [1600, 900, 1600, 900],
    [800, 600, 800, 600], // never scaled up
    [5000, 1, 1600, 1], // never 0
  ])("%i × %i → %i × %i", (w, h, width, height) => {
    expect(fitWithin(w, h)).toEqual({ width, height });
  });
});

describe("photoPath", () => {
  it("puts the photo in the shop's folder under a new name", () => {
    expect(photoPath("kesari-oven", "image/jpeg", "0b1c2d3e")).toBe(
      "kesari-oven/0b1c2d3e.jpg",
    );
  });
});

describe("preparePhoto", () => {
  it("always draws a new WebP, at most 1600 px, and frees the image", async () => {
    const { tools, release } = fakeTools();
    const result = await preparePhoto(file("image/jpeg"), tools);

    expect(result).toEqual({
      ok: true,
      photo: expect.objectContaining({
        type: "image/webp",
        width: 1600,
        height: 1200,
      }),
    });
    expect(tools.encode).toHaveBeenCalledWith(
      expect.anything(),
      { width: 1600, height: 1200 },
      "image/webp",
      0.85,
    );
    expect(release).toHaveBeenCalledOnce();
  });

  it("tries a lower quality when the first try is over 1 MB", async () => {
    const { tools } = fakeTools({
      sizes: { "image/webp@0.85": MAX_PHOTO_BYTES + 1 },
    });
    const result = await preparePhoto(file("image/png"), tools);
    expect(result.ok).toBe(true);
    expect(tools.encode).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.anything(),
      "image/webp",
      0.7,
    );
  });

  it("makes a JPEG where the browser can't make WebP (Safari)", async () => {
    const { tools } = fakeTools({ noWebp: true });
    const result = await preparePhoto(file("image/png"), tools);
    expect(result).toMatchObject({ ok: true, photo: { type: "image/jpeg" } });
  });

  it("gives up as too big when every try is over 1 MB", async () => {
    const big = MAX_PHOTO_BYTES + 1;
    const { tools, release } = fakeTools({
      sizes: {
        "image/webp@0.85": big,
        "image/webp@0.7": big,
        "image/jpeg@0.85": big,
        "image/jpeg@0.7": big,
      },
    });
    expect(await preparePhoto(file("image/jpeg"), tools)).toEqual({
      ok: false,
      problem: "too-big",
    });
    expect(release).toHaveBeenCalledOnce();
  });

  it.each(["image/gif", "image/heic", "application/pdf", ""])(
    "refuses %j without decoding it",
    async (type) => {
      const { tools } = fakeTools();
      expect(await preparePhoto(file(type), tools)).toEqual({
        ok: false,
        problem: "type",
      });
      expect(tools.decode).not.toHaveBeenCalled();
    },
  );

  it("refuses a file over 25 MB without decoding it", async () => {
    const { tools } = fakeTools();
    const result = await preparePhoto(
      file("image/jpeg", MAX_SOURCE_BYTES + 1),
      tools,
    );
    expect(result).toEqual({ ok: false, problem: "too-big" });
    expect(tools.decode).not.toHaveBeenCalled();
  });

  it("calls a file that won't decode unreadable", async () => {
    const { tools } = fakeTools({ decodeFails: true });
    expect(await preparePhoto(file("image/jpeg"), tools)).toEqual({
      ok: false,
      problem: "unreadable",
    });
  });
});

describe("uploadProblem", () => {
  it.each([
    [{ status: 413, statusCode: "413" }, "too-big"],
    [{ status: 400, code: "EntityTooLarge" }, "too-big"],
    [{ status: 400, code: "InvalidMimeType" }, "type"],
    [{ status: 403, statusCode: "403" }, "forbidden"],
    [{ statusCode: "401" }, "forbidden"],
    [{ status: 500 }, "unavailable"],
    [{}, "unavailable"],
  ] as const)("%j → %s", (error, problem) => {
    expect(uploadProblem(error)).toBe(problem);
  });
});
