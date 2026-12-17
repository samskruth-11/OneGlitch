import { expect, screen, userEvent, waitFor, within } from "storybook/test";
import Image from "next/image";
import preview from "../../../../.storybook/preview";
import { PhotoLightbox } from "./photo-lightbox";
import { STAND_IN_PHOTO } from "./product-fixtures";

const meta = preview.meta({
  title: "Admin/PhotoLightbox",
  component: PhotoLightbox,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    src: STAND_IN_PHOTO,
    alt: "The product's photo",
    title: "Photo",
    openLabel: "See the photo larger",
    className: "size-40 rounded-md border bg-muted",
    children: (
      <Image
        src={STAND_IN_PHOTO}
        alt=""
        fill
        sizes="160px"
        className="object-cover"
      />
    ),
  },
});

/**
 * By keyboard: Enter opens the photo large, Escape closes it, focus comes
 * back to the thumbnail.
 */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const thumbnail = canvas.getByRole("button", {
      name: "See the photo larger",
    });
    thumbnail.focus();
    await userEvent.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "Photo" });
    const large = within(dialog).getByRole("img", {
      name: "The product's photo",
    });
    await waitFor(() =>
      expect(large.getBoundingClientRect().width).toBeGreaterThan(300),
    );
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await expect(thumbnail).toHaveFocus();
  },
});

/** Open, for the accessibility check and to compare in both themes. */
export const Open = meta.story({
  play: async ({ canvas }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "See the photo larger" }),
    );
    await screen.findByRole("dialog", { name: "Photo" });
  },
});

/** While the photo is being replaced it doesn't open. */
export const Disabled = meta.story({ args: { disabled: true } });
