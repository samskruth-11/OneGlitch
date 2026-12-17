import { NextIntlClientProvider } from "next-intl";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../../.storybook/preview";
import messages from "@/features/i18n/messages/en.json";
import { MAX_PHOTO_BYTES, type PreparedPhoto } from "../product-photo";
import { PhotoField } from "./photo-field";
import { STAND_IN_PHOTO } from "./product-fixtures";

/** A picked file, as the browser hands it over. */
const jpeg = new File(["not really a photo"], "bun.jpg", {
  type: "image/jpeg",
});

const fileInput = (root: HTMLElement) =>
  root.querySelector<HTMLInputElement>('input[type="file"]')!;

const meta = preview.meta({
  title: "Admin/PhotoField",
  component: PhotoField,
  tags: ["autodocs"],
  args: {
    shopSlug: "kesari-oven",
    initialSrc: null,
    onChange: fn(),
    onBusyChange: fn(),
    upload: fn(async () => ({ ok: true as const })),
    // Stories other than RealPhoto skip the canvas: a fixed, small result.
    prepare: fn(async () => ({
      ok: true as const,
      photo: {
        blob: new Blob(["x"], { type: "image/webp" }),
        type: "image/webp" as const,
        width: 1600,
        height: 1200,
      },
    })),
  },
  decorators: [
    (Story) => (
      <NextIntlClientProvider locale="en" messages={messages}>
        <div className="w-full max-w-md">
          <Story />
        </div>
      </NextIntlClientProvider>
    ),
  ],
});

export const Empty = meta.story({});

/**
 * The photo is a button: it opens the picture large in a dialog; Escape
 * closes it and focus comes back to the photo.
 */
export const WithPhoto = meta.story({
  args: { initialSrc: STAND_IN_PHOTO },
  play: async ({ canvas }) => {
    const photo = canvas.getByRole("button", { name: "See the photo larger" });
    await userEvent.click(photo);
    const dialog = await screen.findByRole("dialog", { name: "Photo" });
    const large = within(dialog).getByRole("img", {
      name: "The product's photo",
    });
    await waitFor(() =>
      expect(large.getBoundingClientRect().width).toBeGreaterThan(300),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(photo).toHaveFocus();
  },
});

/** Open, for the accessibility check and to compare in both themes. */
export const Enlarged = meta.story({
  args: { initialSrc: STAND_IN_PHOTO },
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "See the photo larger" }),
    );
    await screen.findByRole("dialog", { name: "Photo" });
  },
});

/** While it prepares and uploads: the buttons wait. */
export const Uploading = meta.story({
  args: {
    initialSrc: STAND_IN_PHOTO,
    upload: fn(() => new Promise<never>(() => {})),
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.upload(fileInput(canvasElement), jpeg);
    await expect(
      await canvas.findByText("Preparing and uploading the photo…"),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Change photo" }),
    ).toBeDisabled();
  },
});

/** A file that isn't a photo: said plainly, nothing uploaded. */
export const Refused = meta.story({
  args: {
    prepare: fn(async () => ({ ok: false as const, problem: "type" as const })),
  },
  play: async ({ canvas, canvasElement, args }) => {
    await userEvent.upload(fileInput(canvasElement), jpeg);
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "That file isn't a photo we can use.",
    );
    await expect(args.upload).not.toHaveBeenCalled();
  },
});

/**
 * The real thing, in a real browser: a 3000 × 2000 PNG drawn on a canvas
 * goes through the browser's own decode and encode. It must come out at
 * most 1600 px wide, under 1 MB, as WebP (Chromium makes WebP).
 */
export const RealPhoto = meta.story({
  args: { prepare: undefined },
  play: async ({ canvas, canvasElement, args }) => {
    const source = document.createElement("canvas");
    source.width = 3000;
    source.height = 2000;
    const context = source.getContext("2d")!;
    const gradient = context.createLinearGradient(0, 0, 3000, 2000);
    gradient.addColorStop(0, "wheat");
    gradient.addColorStop(1, "saddlebrown");
    context.fillStyle = gradient;
    context.fillRect(0, 0, 3000, 2000);
    const png = await new Promise<Blob>((resolve) =>
      source.toBlob((blob) => resolve(blob!), "image/png"),
    );
    await userEvent.upload(
      fileInput(canvasElement),
      new File([png], "big.png", { type: "image/png" }),
    );

    await canvas.findByText("Photo uploaded. Save the product to keep it.");
    await waitFor(() => expect(args.upload).toHaveBeenCalledOnce());
    const [path, photo] = (args.upload as ReturnType<typeof fn>).mock
      .calls[0] as [string, PreparedPhoto];
    await expect(path).toMatch(/^kesari-oven\/[0-9a-f-]{36}\.webp$/);
    await expect(photo).toMatchObject({
      type: "image/webp",
      width: 1600,
      height: 1067,
    });
    await expect(photo.blob.size).toBeLessThanOrEqual(MAX_PHOTO_BYTES);
    await expect(args.onChange).toHaveBeenCalledWith(path);
  },
});
