import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

// "server-only" throws outside a server bundle; the logic is plain.
vi.mock("server-only", () => ({}));

const { MAX_PHOTO_BYTES, pngToJpeg, sharePhotoDataUrl } =
  await import("./share-photo");

// A real AVIF, made here, so the test needs no network: 40 × 30 pixels in
// our warm sand colour, the shape (not square) the crop must fix.
const avif = await sharp({
  create: { width: 40, height: 30, channels: 3, background: "#C19877" },
})
  .avif()
  .toBuffer();

const serve = (body: BodyInit | null, status = 200) =>
  vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;

/** Decodes a data URL and reads its format and size with sharp. */
async function describeDataUrl(dataUrl: string) {
  const [header = "", base64 = ""] = dataUrl.split(",");
  const meta = await sharp(Buffer.from(base64, "base64")).metadata();
  return {
    header,
    format: meta.format,
    width: meta.width,
    height: meta.height,
  };
}

describe("sharePhotoDataUrl", () => {
  it("turns an AVIF into a square JPEG data URL", async () => {
    const fetchPhoto = serve(new Uint8Array(avif));
    const result = await sharePhotoDataUrl("https://x/p.avif", 16, fetchPhoto);
    expect(fetchPhoto).toHaveBeenCalledWith("https://x/p.avif");
    expect(await describeDataUrl(result!)).toEqual({
      header: "data:image/jpeg;base64",
      format: "jpeg",
      width: 16,
      height: 16,
    });
  });

  it("gives null when the photo isn't there", async () => {
    expect(
      await sharePhotoDataUrl("https://x/p.avif", 16, serve(null, 404)),
    ).toBeNull();
  });

  it("gives null for a file that isn't an image", async () => {
    expect(
      await sharePhotoDataUrl("https://x/p.avif", 16, serve("not a photo")),
    ).toBeNull();
  });

  it("gives null for a download over the size limit", async () => {
    const huge = new Uint8Array(MAX_PHOTO_BYTES + 1);
    expect(
      await sharePhotoDataUrl("https://x/p.avif", 16, serve(huge)),
    ).toBeNull();
  });

  it("gives null when the network fails", async () => {
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await sharePhotoDataUrl("https://x/p.avif", 16, down)).toBeNull();
  });
});

describe("pngToJpeg", () => {
  it("re-encodes a PNG as a JPEG of the same size", async () => {
    const png = await sharp({
      create: { width: 120, height: 63, channels: 3, background: "#F6F1E9" },
    })
      .png()
      .toBuffer();
    const jpeg = await pngToJpeg(new Uint8Array(png).buffer);
    const meta = await sharp(jpeg).metadata();
    expect(meta).toMatchObject({ format: "jpeg", width: 120, height: 63 });
  });

  it("throws on input that isn't an image", async () => {
    await expect(
      pngToJpeg(new TextEncoder().encode("nope").buffer),
    ).rejects.toThrow();
  });
});
