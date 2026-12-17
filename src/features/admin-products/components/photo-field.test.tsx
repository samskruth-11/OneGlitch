import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithIntl } from "@/features/i18n/test-utils";
import type { PreparedPhoto } from "../product-photo";
import { PhotoField, type PhotoFieldProps } from "./photo-field";

const photo: PreparedPhoto = {
  blob: new Blob(["x"], { type: "image/webp" }),
  type: "image/webp",
  width: 1600,
  height: 1200,
};
const picked = new File(["x"], "bun.jpg", { type: "image/jpeg" });

/** The photo shown in the field: decorative inside its "larger" button. */
const thumbnail = () =>
  screen
    .getByRole("button", { name: "See the photo larger" })
    .querySelector("img");

function setup(props: Partial<PhotoFieldProps> = {}) {
  const onChange = vi.fn();
  const onBusyChange = vi.fn();
  const upload = vi.fn(async () => ({ ok: true as const }));
  const prepare = vi.fn(async () => ({ ok: true as const, photo }));
  const view = renderWithIntl(
    <PhotoField
      shopSlug="kesari-oven"
      initialSrc={null}
      onChange={onChange}
      onBusyChange={onBusyChange}
      upload={upload}
      prepare={prepare}
      newId={() => "0b1c2d3e-4f50-4617-8899-aabbccddeeff"}
      {...props}
    />,
  );
  const pick = () => {
    const input =
      view.container.querySelector<HTMLInputElement>('input[type="file"]');
    fireEvent.change(input!, { target: { files: [picked] } });
  };
  return { onChange, onBusyChange, upload, prepare, pick };
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.restoreAllMocks());

describe("PhotoField", () => {
  it("is a labelled group with its hint, and an add button", () => {
    setup();
    const group = screen.getByRole("group", { name: "Photo" });
    expect(group).toHaveAccessibleDescription(/JPEG, PNG, WebP or AVIF/);
    expect(screen.getByRole("button", { name: "Add a photo" })).toBeEnabled();
  });

  it("only offers image types in the file picker", () => {
    const { container } = renderWithIntl(
      <PhotoField
        shopSlug="kesari-oven"
        initialSrc={null}
        onChange={vi.fn()}
        upload={vi.fn()}
      />,
    );
    expect(container.querySelector('input[type="file"]')).toHaveAttribute(
      "accept",
      "image/avif,image/webp,image/jpeg,image/png",
    );
  });

  it("prepares, uploads into the shop's folder, then hands the form the path", async () => {
    const { onChange, onBusyChange, upload, prepare, pick } = setup();
    pick();

    await screen.findByText("Photo uploaded. Save the product to keep it.");
    expect(prepare).toHaveBeenCalledWith(picked);
    expect(upload).toHaveBeenCalledWith(
      "kesari-oven/0b1c2d3e-4f50-4617-8899-aabbccddeeff.webp",
      photo,
    );
    expect(onChange).toHaveBeenCalledWith(
      "kesari-oven/0b1c2d3e-4f50-4617-8899-aabbccddeeff.webp",
    );
    expect(thumbnail()).toBeVisible();
    expect(onBusyChange.mock.calls).toEqual([[true], [false]]);
  });

  it("holds the buttons while it works", async () => {
    let finish: (value: { ok: true }) => void = () => {};
    const { pick } = setup({
      initialSrc: "https://example.test/old.avif",
      upload: () => new Promise((resolve) => (finish = resolve)),
    });
    pick();

    await screen.findByText("Preparing and uploading the photo…");
    expect(screen.getByRole("button", { name: "Change photo" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Remove photo" })).toBeDisabled();
    finish({ ok: true });
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Change photo" }),
      ).toBeEnabled(),
    );
  });

  it("says why a file was refused and uploads nothing", async () => {
    const { onChange, upload, pick } = setup({
      prepare: async () => ({ ok: false, problem: "type" }),
    });
    pick();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That file isn't a photo we can use.",
    );
    expect(upload).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("brings the old photo back when the upload fails", async () => {
    const { onChange, pick } = setup({
      initialSrc: "https://example.test/old.avif",
      upload: async () => ({ ok: false, problem: "unavailable" }),
    });
    pick();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The photo didn't upload.",
    );
    expect(onChange).not.toHaveBeenCalled();
    expect(thumbnail()).toHaveAttribute(
      "src",
      expect.stringContaining("old.avif"),
    );
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:preview");
  });

  it("keeps the last good photo, still valid, when the next upload fails", async () => {
    let made = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++made}`);
    const upload = vi
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, problem: "unavailable" });
    const { pick } = setup({ upload });

    pick();
    await screen.findByText("Photo uploaded. Save the product to keep it.");
    pick();
    await screen.findByRole("alert");

    expect(thumbnail()).toHaveAttribute("src", "blob:1");
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:2");
    expect(URL.revokeObjectURL).not.toHaveBeenCalledWith("blob:1");
  });

  it("removes the photo from the product", () => {
    const { onChange } = setup({ initialSrc: "https://example.test/old.avif" });
    fireEvent.click(screen.getByRole("button", { name: "Remove photo" }));

    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByRole("status")).toHaveTextContent("Photo removed.");
    expect(screen.getByRole("button", { name: "Add a photo" })).toBeVisible();
  });

  it("shows the form's message about the photo", () => {
    setup({ error: "Upload the photo again." });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Upload the photo again.",
    );
  });
});
