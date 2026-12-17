// The browser's own image tools behind preparePhoto (product-photo.ts):
// createImageBitmap decodes the file (and turns phone photos upright from
// their orientation tag, the default `imageOrientation: "from-image"`), a
// canvas draws it at the new size, and canvas.toBlob encodes it. Browser
// only: jsdom has none of these, so the steps around them are tested with
// fakes and this file stays small.
import type { DecodedImage, PhotoTools } from "./product-photo";

type BrowserImage = DecodedImage & { bitmap: ImageBitmap };

export const browserPhotoTools: PhotoTools<BrowserImage> = {
  async decode(file) {
    const bitmap = await createImageBitmap(file);
    return {
      bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  },

  async encode(image, { width, height }, type, quality) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    // JPEG has no transparency: a see-through PNG would turn black, so
    // it's laid on white first. (Pixels of a photo, not a UI colour.)
    if (type === "image/jpeg") {
      context.fillStyle = "white";
      context.fillRect(0, 0, width, height);
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(image.bitmap, 0, 0, width, height);
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  },
};
