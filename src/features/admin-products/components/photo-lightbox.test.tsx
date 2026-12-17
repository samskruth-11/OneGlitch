import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PhotoLightbox } from "./photo-lightbox";
import { STAND_IN_PHOTO } from "./product-fixtures";

function renderLightbox() {
  render(
    <PhotoLightbox
      src={STAND_IN_PHOTO}
      alt="The product's photo"
      title="Photo"
      openLabel="See the photo larger"
    >
      <span>thumbnail</span>
    </PhotoLightbox>,
  );
  return screen.getByRole("button", { name: "See the photo larger" });
}

describe("PhotoLightbox", () => {
  it("opens the photo large, titled, with its alt text", () => {
    fireEvent.click(renderLightbox());
    const dialog = screen.getByRole("dialog", { name: "Photo" });
    expect(dialog).toContainElement(
      screen.getByRole("img", { name: "The product's photo" }),
    );
    // No description to read: Radix (1.8) only sets aria-describedby when
    // a DialogDescription exists, and doesn't warn without one.
    expect(dialog).not.toHaveAttribute("aria-describedby");
  });

  it("closes on Escape and gives focus back to the photo", async () => {
    const trigger = renderLightbox();
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
  });

  it("doesn't open while the photo is being replaced", () => {
    render(
      <PhotoLightbox
        src={STAND_IN_PHOTO}
        alt="The product's photo"
        title="Photo"
        openLabel="See the photo larger"
        disabled
      >
        <span>thumbnail</span>
      </PhotoLightbox>,
    );
    expect(
      screen.getByRole("button", { name: "See the photo larger" }),
    ).toBeDisabled();
  });
});
